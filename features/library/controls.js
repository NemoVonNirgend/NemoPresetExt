import { callGenericPopup, POPUP_TYPE } from '../../../../../popup.js';

export function countLabel(count, singular, plural = singular + 's') {
    return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

export function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
}

export function notify(text, level = 'warning') {
    globalThis.toastr?.[level]?.(text, 'Nemo Library', { escapeHtml: true });
}

export function button(text, handler, icon, title = text) {
    const b = el('button', 'nl-button');
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    if (icon) b.append(el('i', 'fa-solid fa-' + icon));
    if (text) b.append(el('span', '', text));
    b.addEventListener('click', async event => {
        event.stopPropagation();
        if (b.dataset.busy) return;
        b.dataset.busy = '1';
        try { await handler(event); }
        catch (error) { notify(error.message, 'error'); }
        finally { delete b.dataset.busy; }
    });
    return b;
}

export function field(root, label, value = '', type = 'text') {
    const wrap = el('label', 'nl-field');
    const control = el(Array.isArray(type) ? 'select' : type === 'area' ? 'textarea' : 'input', 'text_pole');
    control.setAttribute('aria-label', label);
    if (Array.isArray(type)) {
        for (const option of type) {
            const [id, name] = Array.isArray(option) ? option : [option, option];
            control.add(new Option(name, id));
        }
    } else if (type !== 'area') control.type = type;
    if (type === 'checkbox') {
        control.className = '';
        control.checked = !!value;
        wrap.classList.add('nl-check');
    } else {
        control.value = value ?? '';
        if (type === 'number') control.min = '0';
    }
    wrap.append(el('span', '', label), control);
    root.append(wrap);
    return control;
}

export function panel(title, subtitle) {
    const root = el('div', 'nl-panel');
    root.append(el('h3', '', title));
    if (subtitle) root.append(el('p', 'nl-muted', subtitle));
    return root;
}

export async function confirmPanel(content, okButton, cancelButton = 'Cancel') {
    const result = await callGenericPopup(content, POPUP_TYPE.CONFIRM, '', { okButton, cancelButton, leftAlign: true });
    return result === 1 || result === true;
}
export const display = content => callGenericPopup(content, POPUP_TYPE.DISPLAY, '', { wide: true, leftAlign: true });

export function detail(root, title, body, expanded = false) {
    if (!body) return;
    const section = el('details', 'nl-detail');
    section.open = expanded;
    section.append(el('summary', '', title), el('div', 'nl-prose', body));
    root.append(section);
}

export function facts(root, data) {
    const list = el('dl', 'nl-facts');
    for (const [key, value] of Object.entries(data)) {
        if (value != null && value !== '') list.append(el('dt', '', key), el('dd', '', String(value)));
    }
    root.append(list);
}
