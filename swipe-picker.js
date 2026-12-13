/* CLG swipe list. The host continues to own chat persistence and swipe actions. */
const PAGE_SIZE = 16;

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(label, className, onClick, icon) {
    const node = element('button', className, icon ? undefined : label);
    node.type = 'button';
    if (icon) {
        node.title = label;
        node.setAttribute('aria-label', label);
        const glyph = element('i', icon);
        glyph.setAttribute('aria-hidden', 'true');
        node.append(glyph);
    }
    node.addEventListener('click', event => {
        event.stopPropagation();
        onClick(event);
    });
    return node;
}

// A count can involve a tokenizer request. Never wait for it to show the sheet,
// and never start a request for every alternative in a long conversation.
function visibleCounts(list) {
    const pending = new Map();
    const visible = new Set();
    const cache = new Map();
    let observer, timer, running = false;
    function schedule() {
        if (!running && !timer && visible.size) timer = setTimeout(run, 70);
    }
    async function run() {
        timer = 0;
        const row = visible.values().next().value;
        const job = pending.get(row);
        if (!job) return;
        visible.delete(row);
        running = true;
        try {
            const { getTokenCountAsync } = await import('/scripts/tokenizers.js');
            if (!pending.has(row) || !row.isConnected) return;
            const count = await getTokenCountAsync(job.text, 0);
            if (Number.isFinite(count) && count >= 0 && pending.has(row) && row.isConnected) {
                cache.set(job.text, count);
                job.update(count);
            }
        } catch (error) {
            console.debug('[Clear Liquid Glass] Token count unavailable', error);
        } finally {
            observer?.unobserve(row);
            visible.delete(row);
            pending.delete(row);
            running = false;
            schedule();
        }
    }
    if (typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(entries => {
            for (const item of entries) {
                if (item.isIntersecting && pending.has(item.target)) visible.add(item.target);
                else visible.delete(item.target);
            }
            schedule();
        }, { root: list });
    }
    return {
        watch(row, text, count, update) {
            count ??= cache.get(text);
            update(count);
            if (count != null || !text) return;
            pending.set(row, { text, update });
            if (observer) observer.observe(row);
            else { visible.add(row); schedule(); }
        },
        reset() {
            clearTimeout(timer);
            timer = 0;
            observer?.disconnect();
            pending.clear();
            visible.clear();
        },
    };
}

async function loadHost() {
    const [core, picker, popups, bookmarks, constants, settings, utils, { t }] = await Promise.all([
        import('/script.js'), import('/scripts/swipe-picker.js'), import('/scripts/popup.js'),
        import('/scripts/bookmarks.js'), import('/scripts/constants.js'), import('/scripts/power-user.js'),
        import('/scripts/utils.js'), import('/scripts/i18n.js'),
    ]);
    if (typeof picker.canOpenSwipePickerForMessage !== 'function'
        || typeof picker.canJumpToSwipeForMessage !== 'function') throw new Error('Swipe picker API unavailable');
    return { core, picker, popups, bookmarks, constants, settings, utils, t };
}

export function createSwipePicker() {
    const counter = '.swipes-counter.swipe-picker-enabled';
    let listeners, hostRequest, host, activePopup;

    async function open(messageId) {
        const { core, picker, popups, bookmarks, constants, settings, utils, t } = host;
        const { Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup } = popups;
        if (!picker.canOpenSwipePickerForMessage(messageId)) {
            toastr.info(t`This message has no alternate swipes yet.`);
            return;
        }

        const chat = core.chat;
        const chatId = core.getCurrentChatId();
        const message = chat[messageId];
        const canJump = () => picker.canJumpToSwipeForMessage(messageId);
        const sameMessage = () => core.chat === chat && chat[messageId] === message
            && core.getCurrentChatId() === chatId && Array.isArray(message.swipes);
        const count = () => message.swipes.length;
        const currentIndex = () => Number(message.swipe_id ?? 0);
        // Keep the latest edit, even if the stored active swipe has not yet been synced.
        const rawAt = index => index === currentIndex() ? (message.mes ?? message.swipes[index]) : message.swipes[index];
        const row = () => document.querySelector(`#chat .mes[mesid="${messageId}"]`);
        const clampIndex = value => Math.max(0, Math.min(count() - 1, value));
        let selected = clampIndex(Number(message.swipe_id) || 0);
        let page = Math.floor(selected / PAGE_SIZE);
        let selectedCard, busy = false, branch = null, jumpAction = null, leaving = false;

        const panel = element('div', 'clg-swipe-panel');
        const header = element('header', 'swipe_picker_header clg-swipe-header');
        const title = element('h3', 'margin0', t`Swipe Selection`);
        header.append(title);
        const list = element('div', 'swipe_picker_div clg-swipe-list');
        const counts = visibleCounts(list);
        const footer = element('footer', 'clg-swipe-footer');
        const nav = element('div', 'clg-swipe-pages');
        nav.hidden = true;
        const status = element('span', 'clg-swipe-status');
        status.setAttribute('aria-live', 'polite');
        const previous = button('上一页', 'clg-swipe-icon', () => changePage(page - 1), 'fa-solid fa-chevron-left');
        const next = button('下一页', 'clg-swipe-icon', () => changePage(page + 1), 'fa-solid fa-chevron-right');
        nav.append(previous, status, next);

        const jump = element('div', 'clg-swipe-jump');
        const label = element('label', '', t`Swipe ID`);
        const input = element('input', 'text_pole');
        input.type = 'number';
        input.inputMode = 'numeric';
        input.min = '1';
        input.step = '1';
        label.append(input);
        input.addEventListener('input', () => {
            const index = input.valueAsNumber - 1;
            if (!sameMessage()) return;
            if (Number.isInteger(index) && index >= 0 && index < count()) select(index, true);
            else input.setAttribute('aria-invalid', 'true');
        });
        jump.append(label);
        footer.append(nav, jump);
        panel.append(header, list, footer);

        const popup = new Popup(panel, POPUP_TYPE.DISPLAY, '', {
            large: true, wider: true, animation: 'none', okButton: false, cancelButton: false,
        });
        popup.dlg.classList.add('swipe_picker_popup', 'clg-swipe-popup');
        popup.closeButton.style.display = 'block';
        popup.closeButton.tabIndex = 0;
        for (const control of popup.dlg.querySelectorAll('[autofocus]')) control.removeAttribute('autofocus');
        popup.closeButton.setAttribute('aria-label', t`Close popup`);
        popup.closeButton.setAttribute('role', 'button');
        // Let the sheet title take initial focus, not a numeric input or the X.
        title.tabIndex = -1;
        title.setAttribute('autofocus', '');
        header.append(popup.closeButton);

        const go = button(t`Go`, 'menu_button clg-swipe-go', async () => {
            const target = input.valueAsNumber - 1;
            if (busy || leaving) return;
            if (!sameMessage() || !canJump() || !row()?.querySelector('.mes_block .mes_text')) {
                toastr.warning('当前消息暂时无法切换，请重新打开备选窗口。');
                return;
            }
            if (!Number.isInteger(target) || target < 0 || target >= count()) {
                input.setAttribute('aria-invalid', 'true');
                toastr.warning(t`Enter a swipe ID between 1 and ${count()}.`);
                return;
            }
            if (target === selected && !validEntry(selected, selectedRaw, selectedLength)) {
                toastr.warning('备选回复已变化，请重新选择。');
                render();
                return;
            }
            select(target, false);
            leaving = true;
            jumpAction = { index: target, raw: rawAt(target), length: count() };
            await popup.complete(POPUP_RESULT.AFFIRMATIVE);
        });
        go.hidden = true;
        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || go.hidden) return;
            event.preventDefault();
            event.stopPropagation();
            go.click();
        });
        jump.append(go);

        let selectedRaw, selectedLength;
        function markSelection(reveal) {
            selectedCard?.removeAttribute('highlight');
            selectedCard?.querySelector('.clg-swipe-select').setAttribute('aria-pressed', 'false');
            selectedCard = list.querySelector(`[data-swipe-id="${selected}"]`);
            selectedCard?.setAttribute('highlight', 'true');
            selectedCard?.querySelector('.clg-swipe-select').setAttribute('aria-pressed', 'true');
            selectedRaw = rawAt(selected);
            selectedLength = count();
            input.removeAttribute('aria-invalid');
            if (reveal && selectedCard) {
                const bounds = list.getBoundingClientRect();
                const card = selectedCard.getBoundingClientRect();
                if (card.top < bounds.top || card.height > bounds.height) list.scrollTop += card.top - bounds.top;
                else if (card.bottom > bounds.bottom) list.scrollTop += card.bottom - bounds.bottom;
            }
        }

        function select(index, reveal) {
            selected = index;
            input.value = String(index + 1);
            const nextPage = Math.floor(index / PAGE_SIZE);
            if (nextPage !== page) {
                page = nextPage;
                render();
            }
            markSelection(reveal);
        }

        function changePage(nextPage) {
            if (busy || leaving || !sameMessage() || nextPage < 0 || nextPage * PAGE_SIZE >= count()) return;
            select(nextPage * PAGE_SIZE, true);
        }

        function validEntry(index, text, length) {
            return sameMessage() && count() === length && rawAt(index) === text;
        }

        async function remove(index, text, length) {
            if (busy || leaving || !validEntry(index, text, length) || length <= 1 || core.isGenerating()) return;
            if (index === Number(message.swipe_id) && !canJump()) return;
            busy = true;
            try {
                if (settings.power_user.confirm_message_delete) {
                    const result = await callGenericPopup(t`Are you sure you want to delete swipe #${index + 1}?`, POPUP_TYPE.CONFIRM, null, {
                        okButton: t`Delete Swipe`, cancelButton: t`Cancel`,
                    });
                    if (result !== POPUP_RESULT.AFFIRMATIVE) return;
                }
                if (!listeners || !popup.dlg.open || !validEntry(index, text, length) || core.isGenerating()
                    || (index === Number(message.swipe_id) && !canJump())) return;
                const result = await core.deleteSwipe(index, messageId);
                if (!Number.isInteger(result) || !popup.dlg.open || !sameMessage()) return;
                selected = clampIndex(index < selected ? selected - 1 : selected);
                input.value = String(selected + 1);
                render();
                markSelection(true);
            } catch (error) {
                console.error('[Clear Liquid Glass] Swipe deletion failed', error);
                toastr.error('删除备选回复失败。');
            } finally {
                busy = false;
            }
        }

        function readyToKeep() {
            return listeners && chatId != null && chatId !== '' && popup.dlg.open && !popup.dlg.hasAttribute('closing')
                && sameMessage() && count() > 1 && !message.is_user && !message.is_system
                && !core.isGenerating() && !core.isChatSaving && core.swipeState === constants.SWIPE_STATE.NONE
                && row()?.querySelector('.mes_text') && !row().querySelector('.edit_textarea');
        }

        // Commit only the named card. Never loop over deleteSwipe (one full save
        // per deletion), dispatch a synthetic swipe, or depend on Swipe Keeper.
        async function keepOnly(index, raw, length) {
            if (busy || leaving) return;
            if (!readyToKeep() || !validEntry(index, raw, length) || typeof raw !== 'string') {
                toastr.warning('消息正在变化或保存中，请稍后重试。');
                return;
            }
            busy = true;
            let applied = false;
            try {
                const active = currentIndex();
                const savedText = message.mes;
                const original = message.swipes;
                const texts = original.slice();
                const infos = message.swipe_info;
                const info = infos?.[index];
                if (!Array.isArray(infos) || !info || typeof info !== 'object' || !Number.isInteger(active)
                    || active < 0 || active >= length || typeof core.syncSwipeToMes !== 'function'
                    || typeof core.saveChatConditional !== 'function' || !core.chat_metadata) {
                    toastr.warning('备选信息不完整，未删除任何回复。');
                    return;
                }
                const result = await callGenericPopup(
                    `只保留回复 #${index + 1}？本楼其余 ${length - 1} 条备选将永久删除，无法撤销。`,
                    POPUP_TYPE.CONFIRM, '', {
                        okButton: '只保留此条', cancelButton: '取消', defaultResult: POPUP_RESULT.NEGATIVE,
                    });
                if (result !== POPUP_RESULT.AFFIRMATIVE) return;
                if (!readyToKeep() || !validEntry(index, raw, length) || message.swipes !== original
                    || currentIndex() !== active || message.mes !== savedText
                    || message.swipe_info !== infos || infos[index] !== info
                    || texts.some((text, i) => original[i] !== text)) {
                    toastr.warning('聊天或备选已变化，操作已取消。');
                    return;
                }

                const retained = structuredClone(info);
                if (active === index) {
                    Object.assign(retained, {
                        send_date: message.send_date, gen_started: message.gen_started,
                        gen_finished: message.gen_finished, extra: structuredClone(message.extra ?? {}),
                    });
                }
                const next = { swipes: [raw], swipe_info: [retained], swipe_id: 0 };
                // Let the host map text, timestamps and extra fields onto a temporary
                // message first. Don't mutate the live chat if the mapping fails.
                if (active !== index && !core.syncSwipeToMes(messageId, 0, next)) {
                    throw new Error('Unable to restore swipe metadata');
                }
                const previous = Object.fromEntries(Object.keys(next).map(key => [key, message[key]]));
                const metadata = core.chat_metadata;
                const oldTainted = metadata.tainted;
                Object.assign(message, next);
                metadata.tainted = true;
                try {
                    await core.saveChatConditional();
                } catch (error) {
                    if (message.swipes === next.swipes && message.mes === raw) {
                        Object.assign(message, previous);
                        metadata.tainted = oldTainted;
                    }
                    throw error;
                }
                applied = true;
                if (!sameMessage() || message.swipes !== next.swipes) return;
                if (active === index) {
                    row()?.setAttribute('swipeid', '0');
                } else if (row()) {
                    core.addOneMessage(message, { type: 'swipe', forceId: messageId, scroll: false, showSwipes: false });
                }
                await core.updateSwipeCounter(messageId);
                if (!sameMessage()) return;
                core.refreshSwipeButtons();
                await core.eventSource.emit(core.event_types.MESSAGE_SWIPED, messageId);
                if (popup.dlg.open && !popup.dlg.hasAttribute('closing')) {
                    leaving = true;
                    await popup.completeCancelled();
                }
            } catch (error) {
                console.error('[Clear Liquid Glass] Keep swipe failed', error);
                if (applied && popup.dlg.open && sameMessage()) render();
                toastr.error(applied ? '已保留回复，但界面刷新失败，请检查聊天记录。' : '保留失败，请检查聊天记录。');
            } finally {
                busy = false;
            }
        }

        function buildCard(index, length, canJumpNow) {
            const raw = rawAt(index);
            const text = String(raw ?? '');
            const summary = text.replace(/\s+/g, ' ').trim();
            const info = message.swipe_info?.[index];
            const current = index === currentIndex();
            const card = element('article', 'swipe_picker_block clg-swipe-card');
            card.dataset.swipeId = String(index);
            const choose = () => {
                if (busy || leaving) return;
                if (!validEntry(index, raw, length)) {
                    toastr.warning('备选回复已变化，请重新选择。');
                    render();
                    return;
                }
                select(index, false);
            };
            const number = button(`#${index + 1}${current ? ' ' + t`[Current]` : ''}`, 'clg-swipe-select', choose);
            number.setAttribute('aria-pressed', 'false');
            card.addEventListener('click', event => {
                if (!event.target.closest('button')) choose();
            });

            const date = current ? (message.send_date ?? info?.send_date) : info?.send_date;
            const time = date ? utils.timestampToMoment(date).format('lll') : '';
            const meta = element('div', 'clg-swipe-meta');
            const known = current ? message.extra?.token_count ?? (raw === message.swipes[index] ? info?.extra?.token_count : null)
                : info?.extra?.token_count;
            counts.watch(card, text, known, tokens => {
                const total = tokens == null ? '' : `, ${tokens}t`;
                meta.textContent = `${time ? time + ' ' : ''}(${summary.length} ${t`chars`}${total})`;
            });
            const actions = element('div', 'clg-swipe-controls');
            const preview = element('div', 'clg-swipe-preview', summary || t`(empty swipe)`);
            const expand = button(t`Expand/Collapse`, 'clg-swipe-icon', () => {
                const expanded = card.classList.toggle('clg-swipe-expanded');
                preview.textContent = (expanded ? text : summary) || t`(empty swipe)`;
                expand.setAttribute('aria-expanded', String(expanded));
            }, 'fa-solid fa-chevron-down');
            expand.setAttribute('aria-expanded', 'false');
            const copy = button(t`Copy`, 'clg-swipe-icon', async () => {
                try {
                    await utils.copyText(text);
                    toastr.info(t`Copied!`, '', { timeOut: 2000 });
                } catch {
                    toastr.error('复制备选回复失败。');
                }
            }, 'fa-solid fa-copy');
            const branchButton = button(t`Create Branch`, 'clg-swipe-icon', async () => {
                if (busy || leaving || !validEntry(index, raw, length)) return;
                leaving = true;
                branch = { index, raw, length };
                await popup.completeCancelled();
            }, 'fa-solid fa-code-branch');
            const deleteButton = button(t`Delete Swipe`, 'clg-swipe-icon', () => remove(index, raw, length), 'fa-solid fa-trash-can');
            deleteButton.disabled = length <= 1 || (current && !canJumpNow);
            const keep = button('只保留此条', 'clg-swipe-icon clg-swipe-keep', () => keepOnly(index, raw, length), 'fa-solid fa-list-check');
            keep.disabled = length <= 1 || !!message.is_system;
            actions.append(expand, copy, branchButton, deleteButton, keep);
            card.append(number, meta, actions, preview);
            return card;
        }

        function render() {
            if (!sameMessage() || !popup.dlg.open) return;
            counts.reset();
            const length = count();
            selected = clampIndex(selected);
            input.value = String(selected + 1);
            const pages = Math.max(1, Math.ceil(length / PAGE_SIZE));
            page = Math.floor(selected / PAGE_SIZE);
            const canJumpNow = canJump();
            const fragment = document.createDocumentFragment();
            for (let index = page * PAGE_SIZE; index < Math.min(length, (page + 1) * PAGE_SIZE); index++) {
                fragment.append(buildCard(index, length, canJumpNow));
            }
            list.replaceChildren(fragment);
            list.scrollTop = 0;
            nav.hidden = pages <= 1;
            previous.disabled = page === 0;
            next.disabled = page >= pages - 1;
            status.textContent = `${page + 1} / ${pages}`;
            input.max = String(length);
            go.hidden = !canJumpNow;
            markSelection(false);
        }

        input.value = String(selected + 1);
        activePopup = popup;
        let frame = 0;
        try {
            const resultPromise = popup.show();
            render();
            frame = requestAnimationFrame(() => {
                if (sameMessage() && popup.dlg.open) markSelection(true);
            });
            const result = await resultPromise;
            if (!listeners || !sameMessage() || !row()) return;
            if (branch && validEntry(branch.index, branch.raw, branch.length)) {
                await bookmarks.branchChat(messageId, { swipeId: branch.index });
            } else if (result === POPUP_RESULT.AFFIRMATIVE && jumpAction) {
                if (!canJump() || !row().querySelector('.mes_block .mes_text')
                    || !validEntry(jumpAction.index, jumpAction.raw, jumpAction.length)) {
                    toastr.warning('消息已变化，未切换备选回复。');
                    return;
                }
                const current = Number(message.swipe_id ?? 0);
                const target = jumpAction.index;
                if (target === current) {
                    toastr.info(t`Already showing swipe #${target + 1}.`);
                    return;
                }
                const direction = target > current ? constants.SWIPE_DIRECTION.RIGHT : constants.SWIPE_DIRECTION.LEFT;
                await core.swipe(null, direction, {
                    source: constants.SWIPE_SOURCE.SWIPE_PICKER, forceMesId: messageId, forceSwipeId: target,
                });
            }
        } catch (error) {
            if (popup.dlg.open && !popup.dlg.hasAttribute('closing')) await popup.completeCancelled();
            throw error;
        } finally {
            counts.reset();
            cancelAnimationFrame(frame);
            if (activePopup === popup) activePopup = null;
        }
    }

    function launch(target) {
        if (activePopup) return;
        const messageId = Number(target.closest('#chat .mes[mesid]')?.getAttribute('mesid'));
        if (!Number.isInteger(messageId)) return;
        open(messageId).catch(error => {
            console.error('[Clear Liquid Glass] Swipe picker failed', error);
            toastr.error('备选操作未完成，请检查当前回复。');
        });
    }

    function onClick(event) {
        if (!host || !(event.target instanceof Element)) return;
        const target = event.target.closest('.mes_swipe_picker, ' + counter);
        if (!target?.closest('#chat .mes[mesid]')) return;
        if (event.detail > 0 && target.matches(counter)) document.body.dataset.clgCounterTap = '';
        event.preventDefault();
        event.stopImmediatePropagation();
        launch(target);
    }

    function onKey(event) {
        if (event.key === 'Tab' || ([' ', 'Enter'].includes(event.key) && event.target instanceof Element && event.target.closest(counter))) {
            delete document.body.dataset.clgCounterTap;
        }
        if (!host || ![' ', 'Enter'].includes(event.key) || !(event.target instanceof Element)) return;
        const target = event.target.closest(counter);
        if (!target?.closest('#chat .mes[mesid]')) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) launch(target);
    }

    function onTouchStart(event) {
        if (!host || !(event.target instanceof Element)) return;
        const target = event.target.closest(counter);
        // The native picker starts its long-press timer on touchstart.
        // Keep the browser's default tap synthesis so click still opens CLG.
        if (target?.closest('#chat .mes[mesid]')) {
            document.body.dataset.clgCounterTap = '';
            event.stopImmediatePropagation();
        }
    }

    function stop() {
        delete document.body.dataset.clgCounterTap;
        listeners?.abort();
        listeners = null;
        if (activePopup?.dlg.open) void activePopup.completeCancelled();
    }

    function start() {
        if (listeners) return;
        listeners = new AbortController();
        const options = { capture: true, signal: listeners.signal };
        document.addEventListener('click', onClick, options);
        document.addEventListener('keydown', onKey, options);
        document.addEventListener('touchstart', onTouchStart, options);
        hostRequest ??= loadHost().then(api => { host = api; }).catch(error => {
            console.warn('[Clear Liquid Glass] Using native swipe picker', error);
        });
    }

    return { start, stop };
}
