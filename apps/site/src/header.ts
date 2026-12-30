import { prepareSounds, settings, sounds } from '@tabletop/ui';
import { type GameId, openGame } from './games.ts';

/** The header buttons, and what the page does besides showing the game. Needs no React. */
export async function startPage(id: GameId) {
  const { session } = await openGame(id);
  const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

  const sound = find('#sound');
  const speed = find('#speed');
  const showSettings = () => {
    const { sound: on, fast } = settings.get();
    sound.setAttribute('aria-pressed', String(on));
    speed.setAttribute('aria-pressed', String(fast));
  };
  sound.onclick = () => {
    settings.set({ sound: !settings.get().sound });
    sounds.land();
  };
  speed.onclick = () => settings.set({ fast: !settings.get().fast });
  settings.subscribe(showSettings);
  showSettings();
  document.addEventListener('click', prepareSounds, { capture: true, once: true });

  const end = find('#end');
  const ending = find<HTMLDialogElement>('#ending');
  const menu = find('#menu');
  end.onclick = () => {
    menu.hidePopover();
    const { role, winners } = session.get();
    if (role === 'solo' && winners) session.leave();
    else ending.showModal();
  };
  ending.onclose = () => {
    if (ending.returnValue === 'yes') session.leave();
    ending.returnValue = '';
  };

  let before = session.get();
  const update = () => {
    const now = session.get();
    document.body.dataset.screen = now.screen;
    end.textContent = now.role === 'guest' ? 'Leave game' : 'New game';
    ending.dataset.role = now.role;
    if (now.screen === 'game' && before.screen !== 'game') scrollTo(0, 0);
    const wasElsewhere = before.role === 'guest' || before.screen === 'join';
    if (wasElsewhere && now.role !== 'guest' && now.screen !== 'join') {
      // Without this, a reload would join again.
      history.replaceState(null, '', location.pathname + location.search);
    }
    const myTurn = now.moves.length > 0 && !now.winners;
    const wasMyTurn = before.moves.length > 0 || before.turn.includes(before.me);
    if (now.role !== 'solo' && myTurn && !wasMyTurn) {
      sounds.yourTurn();
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(40);
    }
    if (now.winners && !before.winners && before.screen === 'game') sounds.win();
    before = now;
  };
  session.subscribe(update);
  update();

  const joinFromLink = () => {
    const code = /join=([a-z0-9]+)/i.exec(location.hash)?.[1];
    const { role, code: current } = session.get();
    if (code && !(role !== 'solo' && current === code.toUpperCase())) session.openJoin(code);
  };
  addEventListener('hashchange', joinFromLink);
  joinFromLink();

  // Keeps the screen on while playing across phones.
  let lock: WakeLockSentinel | null = null;
  const stayAwake = async () => {
    if (session.get().role === 'solo' || document.hidden || (lock && !lock.released)) return;
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  };
  document.addEventListener('pointerdown', stayAwake);
  document.addEventListener('visibilitychange', stayAwake);
}
