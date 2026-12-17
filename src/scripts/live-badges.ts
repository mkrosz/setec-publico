/**
 * Selo ao vivo dos cards de palestra e minicurso:
 * "Agora" enquanto a atividade acontece e "Em 40 min" nas próximas 3 horas.
 * O card traz data-live-start / data-live-end (ISO com fuso) e um [data-live-badge].
 */
const SOON_MS = 3 * 60 * 60 * 1000;

function soonLabel(ms: number) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `Em ${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `Em ${h}h${String(rest).padStart(2, '0')}` : `Em ${h}h`;
}

function update() {
  const now = Date.now();
  for (const card of document.querySelectorAll<HTMLElement>('[data-live-start]')) {
    const badge = card.querySelector<HTMLElement>('[data-live-badge]');
    const label = badge?.querySelector<HTMLElement>('[data-live-label]');
    if (!badge || !label) continue;
    const start = Date.parse(card.dataset.liveStart ?? '');
    const end = Date.parse(card.dataset.liveEnd ?? '');
    if (Number.isNaN(start)) continue;

    let state = '';
    if (now >= start && (Number.isNaN(end) || now < end)) {
      state = 'now';
      label.textContent = 'Agora';
    } else if (start > now && start - now <= SOON_MS) {
      state = 'soon';
      label.textContent = soonLabel(start - now);
    }
    badge.dataset.state = state;
    badge.hidden = !state;
  }
}

update();
setInterval(update, 30_000);
