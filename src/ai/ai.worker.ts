/// <reference lib="webworker" />
import { runMember, type ForecastRequest } from '../engine/forecast';
import { evaluatePlan, type Levers } from '../engine/planner';
import type { SimSnapshot } from '../engine/sim';
import type { DemandModelOpts } from '../engine/forecast';

type In =
  | { type: 'snap'; key: number; snap: SimSnapshot }
  | { type: 'member'; id: number; key: number; req: Omit<ForecastRequest, 'snap'>; m: number }
  | { type: 'plan'; id: number; key: number; levers: Levers; horizon: number; seed: number; demand?: DemandModelOpts };

const snaps = new Map<number, SimSnapshot>();

self.onmessage = (e: MessageEvent<In>) => {
  const msg = e.data;
  if (msg.type === 'snap') {
    snaps.set(msg.key, msg.snap);
    // keep only the latest few snapshots
    if (snaps.size > 4) snaps.delete(snaps.keys().next().value as number);
    return;
  }
  const snap = snaps.get(msg.key);
  if (!snap) {
    (self as unknown as Worker).postMessage({ id: msg.id, error: 'missing snapshot' });
    return;
  }
  if (msg.type === 'member') {
    const r = runMember({ ...msg.req, snap }, msg.m);
    (self as unknown as Worker).postMessage({ id: msg.id, result: r }, [r.hot.buffer]);
  } else {
    const r = evaluatePlan({ snap, levers: msg.levers, horizon: msg.horizon, seed: msg.seed, demand: msg.demand });
    (self as unknown as Worker).postMessage({ id: msg.id, result: r });
  }
};
