import { getContext } from '../../../../../extensions.js';
import { button, countLabel, detail, el, facts } from './controls.js';
import { characterInfo } from './model.js';
import { editProfile } from './profiles.js';

async function post(action, avatar, signal) {
    const response = await fetch('/api/characters/' + action, {
        method: 'POST', headers: getContext().getRequestHeaders(), signal,
        body: JSON.stringify({ avatar_url: avatar }),
    });
    if (!response.ok) throw new Error('Could not read character details.');
    return response.json();
}

export async function fullCard(card, signal) {
    if (!card.shallow) return card;
    const data = await post('get', card.avatar, signal);
    if (data.avatar !== card.avatar) throw new Error('Character changed. Refresh the library.');
    return data;
}

export async function characterPreview(library, card, box, signal) {
    const image = el('img', 'nl-portrait');
    image.alt = card.name;
    image.src = '/characters/' + encodeURIComponent(card.avatar);
    const chats = el('small', 'nl-muted', 'Checking chats…');
    box.append(image, button('Character profile', () => editProfile(library, card), 'sliders'), chats);
    void post('chats', card.avatar, signal).then(result => {
        chats.textContent = result.error ? 'Chat count unavailable' : countLabel(Object.keys(result).length, 'chat');
    }).catch(() => { chats.textContent = 'Chat count unavailable'; });
    const full = await fullCard(card, signal);
    if (signal.aborted) return;
    const data = full.data || full;
    const info = characterInfo(full, library.tags(card));
    library.index.set(card.avatar, info);
    facts(box, {
        Creator: info.creator, Version: data.character_version, Tags: info.tags.join(', '),
        'Last chat': info.last ? new Date(info.last).toLocaleString() : 'No activity recorded',
        Lorebook: [info.world, info.embedded && (data.character_book.name || 'Embedded')].filter(Boolean).join(' · '),
        'Est. tokens': info.tokens.toLocaleString(),
    });
    detail(box, 'Token breakdown', Object.entries(info.parts).map(([name, value]) => `${name} · ${value}`).join('\n') + '\nEstimates use four characters per token.');
    detail(box, 'Description', data.description, true);
    detail(box, 'Personality', data.personality);
    detail(box, 'Creator notes', data.creator_notes || full.creatorcomment);
    detail(box, 'First message', data.first_mes);
    for (const [index, message] of (data.alternate_greetings || []).entries()) detail(box, 'Alternate greeting ' + (index + 1), message);
}
