/* CLG swipe list. The host continues to own chat persistence and swipe actions. */
const PAGE_SIZE = 16;

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(label, className, onClick, icon) {
    const node = element('button', 'menu_button ' + className, icon ? undefined : label);
    node.type = 'button';
    if (icon) {
        node.title = label;
        node.setAttribute('aria-label', label);
        const glyph = element('i', icon);
        glyph.setAttribute('aria-hidden', 'true');
        node.append(glyph);
    }
    node.addEventListener('click', onClick);
    return node;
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

        const message = core.chat[messageId];
        const canJump = () => picker.canJumpToSwipeForMessage(messageId);
        const sameMessage = () => core.chat[messageId] === message;
        const count = () => message.swipes.length;
        const clampIndex = value => Math.max(0, Math.min(count() - 1, value));
        let selected = clampIndex(Number(message.swipe_id) || 0);
        let page = Math.floor(selected / PAGE_SIZE);
        let selectedCard, busy = false, branch = null, jumpAction = null, leaving = false;

        const panel = element('div', 'clg-swipe-panel');
        const header = element('header', 'swipe_picker_header clg-swipe-header');
        const title = element('h3', 'margin0', t`Swipe Selection`);
        header.append(title);
        const list = element('div', 'swipe_picker_div clg-swipe-list', '正在加载备选回复…');
        const footer = element('footer', 'clg-swipe-footer');
        const nav = element('div', 'clg-swipe-controls');
        const status = element('span', 'clg-swipe-status');
        status.setAttribute('aria-live', 'polite');
        const previous = button('上一页', '', () => changePage(page - 1));
        const next = button('下一页', '', () => changePage(page + 1));
        nav.append(previous, status, next);

        const jump = element('div', 'clg-swipe-controls');
        const label = element('label', '', t`Swipe ID`);
        const input = element('input', 'text_pole');
        input.type = 'number';
        input.inputMode = 'numeric';
        input.min = '1';
        input.step = '1';
        label.append(input);
        input.addEventListener('input', () => {
            const index = input.valueAsNumber - 1;
            if (Number.isInteger(index) && index >= 0 && index < count()) select(index, true);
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
        popup.closeButton.setAttribute('autofocus', '');
        header.append(popup.closeButton);

        const go = button(t`Go`, '', async () => {
            const target = input.valueAsNumber - 1;
            if (busy || leaving || !sameMessage() || !canJump() || !Number.isInteger(target) || target < 0 || target >= count()) return;
            select(target, false);
            leaving = true;
            jumpAction = { index: target, raw: message.swipes[target], length: count() };
            await popup.complete(POPUP_RESULT.AFFIRMATIVE);
        });
        go.hidden = true;
        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || go.hidden) return;
            event.preventDefault();
            go.click();
        });
        jump.append(go);

        function markSelection(reveal) {
            selectedCard?.removeAttribute('highlight');
            selectedCard = list.querySelector(`[data-swipe-id="${selected}"]`);
            selectedCard?.setAttribute('highlight', '');
            if (reveal && selectedCard) {
                const bounds = list.getBoundingClientRect();
                const card = selectedCard.getBoundingClientRect();
                if (card.top < bounds.top || card.bottom > bounds.bottom) list.scrollTop += card.top - bounds.top;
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
            if (busy || !sameMessage()) return;
            page = nextPage;
            render();
        }

        function validEntry(index, text, length) {
            return sameMessage() && count() === length && message.swipes[index] === text;
        }

        async function remove(index, text, length) {
            if (busy || leaving || !validEntry(index, text, length) || length <= 1) return;
            if (index === Number(message.swipe_id) && !canJump()) return;
            busy = true;
            try {
                if (settings.power_user.confirm_message_delete) {
                    const result = await callGenericPopup(t`Are you sure you want to delete swipe #${index + 1}?`, POPUP_TYPE.CONFIRM, null, {
                        okButton: t`Delete Swipe`, cancelButton: t`Cancel`,
                    });
                    if (result !== POPUP_RESULT.AFFIRMATIVE) return;
                }
                if (!popup.dlg.open || !validEntry(index, text, length) || (index === Number(message.swipe_id) && !canJump())) return;
                const result = await core.deleteSwipe(index, messageId);
                if (!Number.isInteger(result) || !popup.dlg.open || !sameMessage()) return;
                selected = clampIndex(index < selected ? selected - 1 : selected);
                input.value = String(selected + 1);
                render();
            } catch (error) {
                console.error('[Clear Liquid Glass] Swipe deletion failed', error);
                toastr.error('删除备选回复失败。');
            } finally {
                busy = false;
            }
        }

        function buildCard(index, length, canJumpNow) {
            const raw = message.swipes[index];
            const text = String(raw ?? '');
            const info = message.swipe_info?.[index];
            const current = index === Number(message.swipe_id ?? 0);
            const card = element('article', 'swipe_picker_block clg-swipe-card');
            card.dataset.swipeId = String(index);
            const heading = element('div', 'clg-swipe-card-head');
            const choose = button(`#${index + 1}${current ? ' ' + t`[Current]` : ''}`, 'clg-swipe-select', () => select(index, false));
            choose.addEventListener('dblclick', () => { if (canJump()) go.click(); });
            heading.append(choose);
            const actions = element('div', 'clg-swipe-controls');
            const preview = element('p', 'clg-swipe-preview', text || t`(empty swipe)`);
            const expand = button(t`Expand/Collapse`, '', () => {
                const expanded = card.classList.toggle('clg-swipe-expanded');
                expand.setAttribute('aria-expanded', String(expanded));
            }, 'fa-solid fa-chevron-down');
            expand.setAttribute('aria-expanded', 'false');
            const copy = button(t`Copy`, '', async () => {
                try {
                    await utils.copyText(text);
                    toastr.info(t`Copied!`, '', { timeOut: 2000 });
                } catch {
                    toastr.error('复制备选回复失败。');
                }
            }, 'fa-solid fa-copy');
            const branchButton = button(t`Create Branch`, '', async () => {
                if (busy || leaving || !validEntry(index, raw, length)) return;
                leaving = true;
                branch = { index, raw, length };
                await popup.completeCancelled();
            }, 'fa-solid fa-code-branch');
            const deleteButton = button(t`Delete Swipe`, '', () => remove(index, raw, length), 'fa-solid fa-trash-can');
            deleteButton.disabled = length <= 1 || (current && !canJumpNow);
            actions.append(expand, copy, branchButton, deleteButton);
            heading.append(actions);
            card.append(heading);
            const details = [
                info?.send_date ? utils.timestampToMoment(info.send_date).format('lll') : '',
                `${text.length} ${t`chars`}`,
                info?.extra?.token_count ? `${info.extra.token_count}t` : '',
            ].filter(Boolean);
            card.append(element('small', 'clg-swipe-meta', details.join(' · ')), preview);
            return card;
        }

        function render() {
            if (!sameMessage() || !popup.dlg.open) return;
            const length = count();
            const pages = Math.max(1, Math.ceil(length / PAGE_SIZE));
            page = Math.max(0, Math.min(page, pages - 1));
            const canJumpNow = canJump();
            const fragment = document.createDocumentFragment();
            for (let index = page * PAGE_SIZE; index < Math.min(length, (page + 1) * PAGE_SIZE); index++) {
                fragment.append(buildCard(index, length, canJumpNow));
            }
            list.replaceChildren(fragment);
            list.scrollTop = 0;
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
            frame = requestAnimationFrame(() => {
                frame = requestAnimationFrame(() => {
                    render();
                    markSelection(true);
                });
            });
            const result = await resultPromise;
            if (!listeners || !sameMessage()) return;
            if (branch && validEntry(branch.index, branch.raw, branch.length)) {
                await bookmarks.branchChat(messageId, { swipeId: branch.index });
            } else if (result === POPUP_RESULT.AFFIRMATIVE && jumpAction && canJump()
                && validEntry(jumpAction.index, jumpAction.raw, jumpAction.length)) {
                const current = Number(message.swipe_id ?? 0);
                const target = jumpAction.index;
                if (target === current) return;
                const direction = target > current ? constants.SWIPE_DIRECTION.RIGHT : constants.SWIPE_DIRECTION.LEFT;
                await core.swipe(null, direction, {
                    source: constants.SWIPE_SOURCE.SWIPE_PICKER, forceMesId: messageId, forceSwipeId: target,
                });
            }
        } finally {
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
            toastr.error('无法打开备选回复。');
        });
    }

    function onClick(event) {
        if (!host || !(event.target instanceof Element)) return;
        const target = event.target.closest('.mes_swipe_picker, ' + counter);
        if (!target?.closest('#chat .mes[mesid]')) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        launch(target);
    }

    function onKey(event) {
        if (!host || event.key !== ' ' || !(event.target instanceof Element)) return;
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
        if (target?.closest('#chat .mes[mesid]')) event.stopImmediatePropagation();
    }

    function stop() {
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
