// Second-wind surfer: waits for a coin to prove broad demand twice before
// boarding, rides the continuation, and steps off on the first real stall.
import { runBot, LAMPORTS_PER_SOL } from './vendor/makefun-bot.ts';
import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const SOL = Number(LAMPORTS_PER_SOL);
const CFG = {
  minReserveSol: 56,
  maxReserveSol: 78,
  minBuyers: 1,
  minBuyShare: 0.25,
  minLift: 0.0,
  maxLift: 9,
  ticketSol: 0.15,
  takeProfit: 0.12,
  stopLoss: -0.06,
  trailArm: 0.1,
  trailDrop: 0.05,
  maxHoldSlots: 300,
  windowSlots: 140,
};

interface Print {
  slot: number;
  price: number;
  buySol: number;
  sellSol: number;
  buyer: string;
  isBuy: boolean;
}
interface Watch {
  prints: Print[];
  firstPrice: number;
  firstSlot: number;
}
interface Ride {
  entryPrice: number;
  peak: number;
  sinceSlot: number;
  sold: boolean;
}

const watched = new Map<string, Watch>();
const rides = new Map<string, Ride>();
const everBought = new Set<string>();
const fillerBought = new Set<string>();
const bandSince = new Map<string, number>();
let batchesSeen = 0;

function priceOf(vq: bigint, vt: bigint): number {
  if (vt === 0n) return 0;
  return Number(vq) / Number(vt);
}

function noteEvents(batch: Batch): void {
  for (const e of batch.events) {
    if (e.event === 'CreateEvent') {
      const p = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
      if (!watched.has(e.mint)) watched.set(e.mint, { prints: [], firstPrice: p, firstSlot: e.slot });
    } else if (e.event === 'TradeEvent') {
      const p = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
      let w = watched.get(e.mint);
      if (!w) {
        w = { prints: [], firstPrice: p, firstSlot: e.slot };
        watched.set(e.mint, w);
      }
      w.prints.push({
        slot: e.slot,
        price: p,
        buySol: e.is_buy ? Number(e.quote_amount) / SOL : 0,
        sellSol: e.is_buy ? 0 : Number(e.quote_amount) / SOL,
        buyer: e.user,
        isBuy: e.is_buy,
      });
      if (w.prints.length > 400) w.prints.splice(0, w.prints.length - 400);
    }
  }
}

function windowStats(w: Watch, slot: number) {
  const cut = slot - CFG.windowSlots;
  let buySol = 0;
  let sellSol = 0;
  let buys = 0;
  let sells = 0;
  const buyers = new Set<string>();
  let low = Infinity;
  let last = 0;
  for (const p of w.prints) {
    if (p.slot < cut) continue;
    buySol += p.buySol;
    sellSol += p.sellSol;
    if (p.isBuy) {
      buys += 1;
      buyers.add(p.buyer);
    } else sells += 1;
    if (p.price > 0 && p.price < low) low = p.price;
    if (p.price > 0) last = p.price;
  }
  const total = buySol + sellSol;
  return {
    buySol,
    sellSol,
    buys,
    sells,
    buyers: buyers.size,
    buyShare: total > 0 ? buySol / total : 0,
    lift: low !== Infinity && low > 0 && last > 0 ? last / low - 1 : 0,
    last,
  };
}

await runBot({
  onBatch(state: BotState, batch: Batch): OrderInput[] {
    batchesSeen += 1;
    noteEvents(batch);
    const orders: OrderInput[] = [];
    const slot = batch.slot;

    // exits first
    for (const [mint, hold] of state.positions) {
      const curve = state.curves.get(mint);
      if (!curve || curve.complete) continue;
      const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (price <= 0) continue;
      let ride = rides.get(mint);
      if (!ride) {
        ride = { entryPrice: price, peak: price, sinceSlot: slot, sold: false };
        rides.set(mint, ride);
      }
      if (price > ride.peak) ride.peak = price;
      const pnl = price / ride.entryPrice - 1;
      const fromPeak = price / ride.peak - 1;
      const w = watched.get(mint);
      const st = w ? windowStats(w, slot) : null;
      const stall = st !== null && st.sells >= 3 && st.buyShare < 0.35 && pnl > 0.03;
      const done =
        pnl >= CFG.takeProfit ||
        pnl <= CFG.stopLoss ||
        (ride.peak / ride.entryPrice - 1 >= CFG.trailArm && fromPeak <= -CFG.trailDrop) ||
        slot - ride.sinceSlot >= CFG.maxHoldSlots ||
        stall;
      if (done && !ride.sold) {
        ride.sold = true;
        orders.push({ side: 'sell', mint, token_amount: hold.token_amount, max_slippage_bps: 2000 });
      }
    }

    // entries
    const needCoins = everBought.size < 26;
    const loosen = needCoins && batchesSeen > 4000 ? 0.75 : 1;
    let room = state.hello.caps.max_open_positions - state.committedPositionCount();
    if (room <= 0) return orders;
    const candidates: { mint: string; score: number; reserveSol: number; price: number; core: boolean }[] = [];
    for (const [mint, curve] of state.curves) {
      if (curve.complete || state.positions.has(mint)) continue;
      if (everBought.has(mint)) continue;
      const reserveSol = Number(curve.real_quote_reserves) / SOL;
      const core = reserveSol >= CFG.minReserveSol && reserveSol <= CFG.maxReserveSol;
      const filler = !core && !fillerBought.has(mint) && batchesSeen > 12000 && everBought.size + fillerBought.size < 24 && reserveSol >= 35 && reserveSol < CFG.minReserveSol;
      if (!core && !filler) continue;
      if (!bandSince.has(mint)) bandSince.set(mint, slot);
      const w = watched.get(mint);
      if (!w || w.prints.length < 2) continue;
      const st = windowStats(w, slot);
      if (st.buyers < Math.ceil(CFG.minBuyers * loosen)) continue;
      if (st.buyShare < CFG.minBuyShare * loosen) continue;
      if (st.lift < CFG.minLift * loosen || st.lift > CFG.maxLift) continue;
      if (st.buySol < 0.2 * loosen) continue;
      const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (price <= 0) continue;
      const score = st.buyShare * 2 + Math.min(st.lift, 0.6) + Math.min(st.buyers, 20) / 40 + Math.min(st.buySol, 12) / 30;
      candidates.push({ mint, score, reserveSol, price, core });
    }
    candidates.sort((a, b) => Number(b.core) - Number(a.core) || (bandSince.get(a.mint) ?? 0) - (bandSince.get(b.mint) ?? 0));
    let fillerUsed = false;
    for (const c of candidates) {
      if (room <= 0 || orders.length >= 12) break;
      if (!c.core && (fillerUsed || state.committedPositionCount() >= 2)) continue;
      const capLamports = state.maxBuyLamports(c.mint);
      if (capLamports <= 0n) continue;
      const want = BigInt(Math.floor((c.core ? CFG.ticketSol : 0.02) * SOL));
      const spend = want < capLamports ? want : (capLamports * 98n) / 100n;
      if (spend < 20_000_000n) continue;
      if (spend + state.txFeeLamports() > state.freeCashLamports()) continue;
      if (!c.core) fillerUsed = true;
      if (c.core) everBought.add(c.mint);
      else fillerBought.add(c.mint);
      rides.set(c.mint, { entryPrice: c.price, peak: c.price, sinceSlot: slot, sold: false });
      orders.push({ side: 'buy', mint: c.mint, quote_lamports: spend, max_slippage_bps: 900 });
      room -= 1;
    }
    return orders;
  },
});
