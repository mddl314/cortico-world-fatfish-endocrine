import assert from 'node:assert/strict';
import test from 'node:test';
import definition from '../index.js';
import panel from '../panel.js';
import { createEngine } from '../engine.js';

test('simulation uses the configured clock and preserves hormone decay', () => {
  const start = Date.UTC(2026, 11, 2, 0);
  const engine = createEngine({ now: start, localHour: () => 8 });
  assert.equal(engine.state(start).hour, 8);
  assert.equal(engine.push('cortisol', 40).ok, true);
  const levelAfter = (seconds) => engine.state(start + seconds * 1000).items.find(({ id }) => id === 'cortisol').pulse;
  assert.equal(levelAfter(0), 40);
  assert.equal(levelAfter(120), 14.7);
});

test('World panel and tool share the same instance and keep prompt injection opt-in', async (t) => {
  const cfg = definition.defaults();
  const world = definition.create({ cfg, timezone: 'Asia/Shanghai' });
  const ui = world.webUi();
  const id = ui.panels[0].id;
  assert.equal(typeof panel.panels[id].mount, 'function');
  const tool = world.tools()[0];
  const read = () => ui.invoke(id, 'state');
  const action = (input) => ui.invoke(id, 'action', [input]);

  await world.start();
  t.after(() => world.stop());
  assert.equal(world.envPromptVars(), null);
  const initial = await read();
  assert.equal(initial.items.length, 15);
  assert.equal(initial.diseases.length, 17);
  assert.equal(initial.drugs.length, 12);
  assert.equal(initial.cycle.day, 1);
  assert.equal((await action({ action: 'cycleSet', day: 14 })).cycle.phase, 'ovulation');
  assert.equal(JSON.parse(await tool.handler({ action: 'cycleAdvance' })).cycle.day, 15);
  assert.equal((await action({ action: 'scenario', name: 'scare' })).items.some(({ pulse }) => pulse > 0), true);

  const disease = 'dsh-insomnia';
  const afterTrigger = await action({ action: 'trigger', disease });
  const severity = afterTrigger.diseases.find(({ slug }) => slug === disease).severity;
  assert.ok(severity >= 30);
  const afterDrug = await action({ action: 'drug', drug: 'melatonin' });
  assert.ok(afterDrug.diseases.find(({ slug }) => slug === disease).severity < severity);
  assert.equal((await action({ action: 'cure', disease })).diseases.find(({ slug }) => slug === disease).curing, true);
  assert.equal((await action({ action: 'mood', mood: 'happy', label: 'custom UI label', intensity: 50 })).mood.label, 'custom UI label');
  assert.equal((await action({ action: 'mental', state: 'manic' })).mental.rare, true);
  assert.equal((await action({ action: 'mentalClear' })).mental.rare, false);

  assert.equal((await tool.handler({ action: 'inject', hormone: '__proto__' })).failed, true);
  await assert.rejects(action({ action: 'scenario', name: 'toString' }), /unknown scenario/);
  await assert.rejects(action({ action: 'cycleSet', day: 29 }), /1\.\.28/);
  const modelView = JSON.parse(await tool.handler({ action: 'status' }));
  assert.ok(modelView.hormones.every(({ value, level }) => value === undefined && level));
  cfg.injectPrompt = true;
  assert.match(Object.values(world.envPromptVars())[0], /开心/);
  assert.doesNotMatch(Object.values(world.envPromptVars())[0], /custom UI label/);
  cfg.injectPrompt = false;
  assert.equal(world.envPromptVars(), null);
  await world.stop();
  await assert.rejects(read(), /尚未启动/);
});
