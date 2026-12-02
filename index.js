import { fileURLToPath } from 'node:url';
import {
  createEngine, DRUGS, HORMONES, levelOf, MENTAL_STATES, renderStateText, SCENARIOS,
} from './engine.js';

const ID = 'fatfish-endocrine';
const LABEL = '大肥鱼内分泌';
const PANEL = 'simulation';
const STYLE = `${ID}.style`;
const PROMPT = fileURLToPath(new URL('./env-prompt.md', import.meta.url));
const DEFAULTS = { enabled: false, injectPrompt: false };
const READ_ACTIONS = ['status', 'preview', 'cycle'];
const MOOD_LABELS = {
  calm: '平静', happy: '开心', excited: '兴奋', anxious: '焦虑',
  angry: '生气', sad: '低落', tired: '疲惫', close: '亲密',
};

function mood(args) {
  if (args.effects !== undefined && (!Array.isArray(args.effects) || args.effects.length > HORMONES.length)) {
    return { ok: false, error: '心情效果必须是数组，最多 15 项。' };
  }
  const id = typeof args.mood === 'string' ? args.mood.trim().slice(0, 32) : '';
  const label = typeof args.label === 'string' ? args.label.trim().slice(0, 32) : '';
  return {
    ok: true, id, label: label || (Object.hasOwn(MOOD_LABELS, id) ? MOOD_LABELS[id] : id),
    intensity: args.intensity, effects: args.effects,
    valence: args.valence, arousal: args.arousal,
  };
}

const ACTIONS = {
  push: (engine, a) => engine.push(a.hormone, a.delta),
  inject: (engine, a) => engine.inject(a.hormone, a.delta ?? 20),
  drug: (engine, a) => engine.takeDrug(a.drug),
  scenario: (engine, a) => engine.applyScenario(a.name),
  trigger: (engine, a) => engine.triggerDisease(a.disease),
  relief: (engine, a) => engine.reliefDisease(a.disease, a.relief),
  cure: (engine, a) => engine.cureDisease(a.disease),
  cycleAdvance: (engine, a, now) => engine.advanceCycle(a.n ?? 1, now),
  cycleSet: (engine, a, now) => engine.setCycleDay(a.day, now),
  cycleReset: (engine, _a, now) => engine.resetCycle(now),
  mood(engine, a) {
    const next = mood(a);
    return next.ok ? engine.setMood(next) : next;
  },
  moodClear: (engine) => engine.clearMood(),
  mental: (engine, a) => engine.setMental(a),
  mentalClear: (engine) => engine.clearMental(),
};

const TOOL = {
  name: 'fatfish_endocrine',
  description: '查看或按用户要求调整鳍鳍的虚构身体状态。status 查看激素和疾病档位，preview 预览风格提示词，cycle 查看周期。可模拟激素脉冲、场景、疾病、处理措施、周期和心情变化。数值采用角色模拟刻度。',
  tags: ['read', 'write', 'snapshot'],
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['action'],
    properties: {
      action: { type: 'string', enum: [...READ_ACTIONS, ...Object.keys(ACTIONS)] },
      hormone: { type: 'string', enum: HORMONES.map(({ id }) => id) },
      delta: { type: 'number', minimum: -80, maximum: 80, description: '模拟刻度。inject 时限于 ±60，省略为 20。' },
      drug: { type: 'string', enum: DRUGS.map(({ id }) => id) },
      name: { type: 'string', enum: Object.keys(SCENARIOS) },
      disease: { type: 'string', description: '疾病 slug，由 status 返回。' },
      relief: { type: 'string', description: '缓解方式 id，由 status 返回。' },
      day: { type: 'integer', minimum: 1, maximum: 28 },
      n: { type: 'integer', minimum: -27, maximum: 27, description: '推进天数。默认 1 天。' },
      mood: { type: 'string', maxLength: 32, description: '如 calm、happy、anxious。' },
      label: { type: 'string', maxLength: 32 },
      intensity: { type: 'number', minimum: 0, maximum: 100 },
      valence: { type: 'number' },
      arousal: { type: 'number' },
      effects: {
        type: 'array',
        maxItems: HORMONES.length,
        items: {
          type: 'object', additionalProperties: false, required: ['hormone', 'delta'],
          properties: {
            hormone: { type: 'string', enum: HORMONES.map(({ id }) => id) },
            delta: { type: 'number', minimum: -15, maximum: 15 },
            tauSec: { type: 'number', minimum: 30, maximum: 1800 },
          },
        },
      },
      load: { type: 'number', minimum: 0, maximum: 100 },
      protect: { type: 'number', minimum: 0, maximum: 100 },
      sensitization: { type: 'number', minimum: 0, maximum: 100 },
      state: { type: 'string', enum: Object.keys(MENTAL_STATES) },
    },
  },
  summary: { zh: '查看或调整鳍鳍的虚构内分泌状态。', en: 'Read or adjust Qiqi’s fictional endocrine state.' },
};

function localHourAt(timezone) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return (timestamp) => {
    const parts = Object.fromEntries(format.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    return Number(parts.hour) + Number(parts.minute) / 60 + Number(parts.second) / 3600;
  };
}

function styleFor({ items, diseases, cycle, mood: currentMood, mental }) {
  const promptMood = Object.hasOwn(MOOD_LABELS, currentMood.id)
    ? { ...currentMood, label: MOOD_LABELS[currentMood.id], adj: undefined }
    : null;
  return renderStateText(items, diseases, cycle, promptMood, mental);
}

function create({ cfg, timezone }) {
  const localHour = localHourAt(timezone);
  let engine;
  let timer;

  function execute(input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, error: '操作参数必须是对象。' };
    }
    const { action } = input;
    if (typeof action !== 'string' || (!READ_ACTIONS.includes(action) && !Object.hasOwn(ACTIONS, action))) {
      return { ok: false, error: '未知的内分泌操作。' };
    }
    const now = Date.now();
    engine.tick(now);
    const result = READ_ACTIONS.includes(action) ? { ok: true } : ACTIONS[action](engine, input, now);
    return result.ok ? { result, state: engine.state(now) } : result;
  }

  function view(state) {
    return {
      ...state,
      preview: styleFor(state),
      injectPrompt: cfg.injectPrompt === true,
      drugs: DRUGS.map(({ id, name, intro }) => ({ id, name, intro })),
      scenarios: Object.values(SCENARIOS).map(({ id, label }) => ({ id, label })),
      mentalStates: Object.entries(MENTAL_STATES).map(([id, { label }]) => ({ id, label: label || '平稳' })),
    };
  }

  const { summary: _summary, ...toolSchema } = TOOL;
  return {
    id: ID,
    async start() {
      clearInterval(timer);
      engine = createEngine({ localHour });
      timer = setInterval(() => engine.tick(), 30_000);
      timer.unref();
    },
    async stop() {
      clearInterval(timer);
      engine = undefined;
    },
    envPromptVars() {
      return engine && cfg.injectPrompt === true ? { [STYLE]: styleFor(engine.state()) } : null;
    },
    tools() {
      return [{
        ...toolSchema,
        barrierAfter: true,
        async handler(args) {
          if (!engine) return { failed: true, text: '内分泌模拟尚未启动。' };
          const out = execute(args);
          if (!out.state) return { failed: true, text: out.error };
          const { state } = out;
          if (args.action === 'preview') return styleFor(state);
          return JSON.stringify({
            action: args.action,
            cycle: state.cycle,
            ...(args.action === 'cycle' ? {} : {
              hormones: state.items.map(({ id, name, value }) => ({ id, name, level: levelOf(value) })),
              diseases: state.diseases.map(({ slug, name, active, curing, tier, reliefs }) => ({ slug, name, active, curing, tier, reliefs })),
              mood: state.mood.id,
              mental: state.mental.label,
            }),
          });
        },
      }];
    },
    webUi() {
      return {
        label: LABEL,
        panels: [{ id: PANEL, title: '身体状态模拟', getMethods: ['state'] }],
        async invoke(panel, method, args = []) {
          if (panel !== PANEL || (method !== 'state' && method !== 'action')) throw new Error('未知的面板操作。');
          if (!engine) throw new Error('内分泌模拟尚未启动。');
          if (method === 'state') return view(engine.state());
          const out = execute(args[0]);
          if (!out.state) throw new Error(out.error);
          return view(out.state);
        },
        config: [{
          id: `world:${ID}`,
          owner: `world:${ID}`,
          schema: {
            type: 'object', title: LABEL,
            properties: {
              [`worlds.${ID}.injectPrompt`]: {
                type: 'boolean', default: false, 'x-hot': false,
                title: '将身体状态用于对话语气',
                description: 'Cortico 下一次重建上下文时读取模拟状态，仅用于角色表达。',
              },
            },
          },
        }],
        promptDocs: [{
          role: 'envPrompt', key: `worlds.${ID}.envPrompt`, path: PROMPT,
          title: '身体状态语气提示词', description: '来自内分泌模拟的角色表达提示。',
          vars: [{ name: STYLE, description: '当前状态和语气提示。', multiline: true }],
        }],
      };
    },
  };
}

export default {
  id: ID,
  label: LABEL,
  defaults: () => ({ ...DEFAULTS }),
  create,
  describe: { tools: [TOOL], events: [] },
};
