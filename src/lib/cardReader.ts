import type { CardSide, CarteGrise } from './types';

/** Lecteur de carte grise qui tourne dans le téléphone (page public/ocr). */
export interface CardReaderHandle {
  /** Lance reader_unavailable si ce téléphone ne peut pas lire lui-même. */
  read(photo: string, side: CardSide): Promise<CarteGrise>;
}

export interface CardReaderProps { onPreparing: (on: boolean) => void }

export interface ReadRequest { id: string; side: CardSide; photo: string }

type Reply =
  | { ocr: 'ready' | 'failed' }
  | { ocr: string; card?: CarteGrise; error?: string };

const READY_MS = 120_000; // premier usage : environ 25 Mo à télécharger
const READ_MS = 90_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('reader_unavailable')), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** Fait correspondre les demandes de l'app et les réponses de la page de lecture. */
export class CardBridge {
  private count = 0;
  private waiting = new Map<string, { ok: (c: CarteGrise) => void; fail: (e: Error) => void }>();
  private markReady!: () => void;
  private markFailed!: (e: Error) => void;
  private ready = new Promise<void>((ok, fail) => { this.markReady = ok; this.markFailed = fail; });
  isReady = false;

  constructor() { this.ready.catch(() => {}); }

  onReply(m: Reply | null | undefined) {
    if (!m?.ocr) return;
    if (m.ocr === 'ready') { this.isReady = true; this.markReady(); return; }
    if (m.ocr === 'failed') { this.fail(); return; }
    const w = this.waiting.get(m.ocr);
    if (!w || !('card' in m || 'error' in m)) return;
    this.waiting.delete(m.ocr);
    if (m.card) w.ok(m.card);
    else w.fail(new Error(m.error && m.error !== 'engine' ? m.error : 'reader_unavailable'));
  }

  /** La page ne s'ouvre pas ou s'est arrêtée. */
  fail() {
    const e = new Error('reader_unavailable');
    this.markFailed(e);
    this.waiting.forEach((w) => w.fail(e));
    this.waiting.clear();
  }

  async read(photo: string, side: CardSide, send: (r: ReadRequest) => void): Promise<CarteGrise> {
    await withTimeout(this.ready, READY_MS);
    const id = `r${++this.count}`;
    const answer = new Promise<CarteGrise>((ok, fail) => { this.waiting.set(id, { ok, fail }); });
    send({ id, side, photo });
    return withTimeout(answer, READ_MS).finally(() => this.waiting.delete(id));
  }
}
