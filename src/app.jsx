import React, { useEffect, useMemo, useRef, useState } from "react";

/** ===== Config base ===== */
const WIDTH = 960;
const SPEED_BASE = 120;             // px/s
const MANUAL_COOLDOWN_MS = 3500;    // DEBUG manual (3,5s)
const BUFFER_BURST_COUNT = 5;       // até 5 peças no burst
const BUFFER_COOLDOWN_MS = 25000;   // 25s recarga
const NO_DEFECT_GOAL_MS = 45000;    // 45s sem defeitos p/ desafio

// Linha (sem emojis)
const STATIONS = [
  { x: 200, kind: "ASSEMBLER" },
  { x: 380, kind: "PAINTER" },
  { x: 560, kind: "TESTER" },
  { x: 740, kind: "VISION" },
  { x: 900, kind: "PACKER" },
];

// Estágios (sem ícones)
const nextStage = (s) =>
  s === "raw"
    ? "asm"
    : s === "asm"
    ? "paint"
    : s === "paint"
    ? "tst"
    : s === "tst"
    ? "insp"
    : s === "insp"
    ? "pkg"
    : s;
const stageClass = (s) =>
  s === "raw"
    ? "raw"
    : s === "asm"
    ? "asm"
    : s === "paint"
    ? "paint"
    : s === "tst"
    ? "tst"
    : s === "insp"
    ? "insp"
    : "pkg";
const stageIcon = (s) => ""; // sem ícone visual
const fmt = (n) => Number(n).toFixed(1);

/** ===== Persistência ===== */
const LS_KEY = "idle-factory-edu-v7-recipes-quality-research";
const loadSave = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "{}") || {};
  } catch {
    return {};
  }
};
const saveAll = (s) => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {}
};

/** ===== Economia helpers ===== */
function roundMoney(x) {
  return Number(x.toFixed(2));
}
function canAfford(bal, cost) {
  return roundMoney(bal) + 1e-6 >= cost;
}
function pay(bal, cost) {
  return roundMoney(roundMoney(bal) - cost);
}

/** ===== Defeitos simples ===== */
const ASM_DEFECTS = [
  { name: "Superaquecimento", desc: "Use ≥ 400 ms para evitar calor.", ok: (ms) => ms >= 400 },
  { name: "Fino ajuste", desc: "Operar entre 320–380 ms.", ok: (ms) => ms >= 320 && ms <= 380 },
  { name: "Vibração", desc: "Evite múltiplos de 50 ms.", ok: (ms) => ms % 50 !== 0 },
];
const PNT_DEFECTS = [
  { name: "Tinta espessa", desc: "Use ≥ 380 ms para cobertura.", ok: (ms) => ms >= 380 },
  { name: "Secagem rápida", desc: "Não use > 520 ms (craquela).", ok: (ms) => ms <= 520 },
];
const TST_DEFECTS = [
  { name: "Sensor lento", desc: "Use ≥ 420 ms.", ok: (ms) => ms >= 420 },
  { name: "Calibração fina", desc: "360–420 ms.", ok: (ms) => ms >= 360 && ms <= 420 },
];
const VIS_DEFECTS = [
  { name: "Câmera lenta", desc: "Use ≥ 410 ms.", ok: (ms) => ms >= 410 },
  { name: "Iluminação dura", desc: "Evite múltiplos de 60 ms.", ok: (ms) => ms % 60 !== 0 },
];
const PKG_DEFECTS = [
  { name: "Fita fraca", desc: "Use ≥ 430 ms para selar.", ok: (ms) => ms >= 430 },
  { name: "Caixa delicada", desc: "Evite ≥ 520 ms (amassa).", ok: (ms) => ms < 520 },
];

/** ===== Receitas de Pintura ===== */
const PAINT_RECIPES = {
  primer: {
    key: "primer",
    name: "Primer Cinza",
    cost: 8,
    bonus: 0.2,
    window: [380, 520],
    center: 450,
    tight: 20,
  },
  red: {
    key: "red",
    name: "Vermelho Premium",
    cost: 16,
    bonus: 0.4,
    window: [420, 500],
    center: 460,
    tight: 15,
  },
  blue: {
    key: "blue",
    name: "Azul Metálico",
    cost: 20,
    bonus: 0.5,
    window: [440, 480],
    center: 460,
    tight: 10,
  },
};

/** ===== Bônus de Qualidade (VISION) ===== */
const QUALITY_BONUS = { Q1: 0.0, Q2: 0.1, Q3: 0.2, Q4: 0.35 };

/** ===== App ===== */
export default function App() {
  const saved = loadSave();

  /* Telas & abas */
  const [screen, setScreen] = useState(() => saved.screen || "start");
  const [playerName, setPlayerName] = useState(() => saved.playerName || "");
  const [tab, setTab] = useState(() => saved.tab || "factory");
  const [seenTutorial, setSeenTutorial] = useState(
    () => saved.seenTutorial ?? false
  );
  const [tutorialOpen, setTutorialOpen] = useState(
    () => !saved.seenTutorial
  );

  /* Economia */
  const [coins, setCoins] = useState(() => saved.coins ?? 0);
  const [speedLvl, setSpeedLvl] = useState(() => saved.speedLvl ?? 0);

  /* Upgrades existentes */
  const [sensorLvl, setSensorLvl] = useState(() => saved.sensorLvl ?? 0);
  const [optLvl, setOptLvl] = useState(() => saved.optLvl ?? 0);
  const [stbActiveUntil, setStbActiveUntil] = useState(
    () => saved.stbActiveUntil ?? 0
  );
  const [stbCooldownUntil, setStbCooldownUntil] = useState(
    () => saved.stbCooldownUntil ?? 0
  );

  /* Novos upgrades/habilidades */
  const [storageLvl, setStorageLvl] = useState(
    () => saved.storageLvl ?? 0
  );
  const [maintLvl, setMaintLvl] = useState(() => saved.maintLvl ?? 0);
  const [bufferCooldownUntil, setBufferCooldownUntil] = useState(
    () => saved.bufferCooldownUntil ?? 0
  );

  /* Linha */
  const [items, setItems] = useState([]); // {id,x,stage,transforms,holdUntil,prevX,sensorMask,q?,paintRecipeKey?}
  const [busyUntil, setBusyUntil] = useState(STATIONS.map(() => 0));

  /* Máquinas + tempos */
  const [brokenAsm, setBrokenAsm] = useState(
    () => saved.brokenAsm ?? true
  );
  const [asmMs, setAsmMs] = useState(() => saved.asmMs ?? 450);

  // As 3 primeiras aparecem desbloqueadas porém quebradas inicialmente
  const [painterUnlocked, setPainterUnlocked] = useState(
    () => saved.painterUnlocked ?? true
  );
  const [painterMs, setPainterMs] = useState(
    () => saved.painterMs ?? 450
  );
  const [brokenPnt, setBrokenPnt] = useState(
    () => saved.brokenPnt ?? true
  );

  const [testerUnlocked, setTesterUnlocked] = useState(
    () => saved.testerUnlocked ?? true
  );
  const [testerMs, setTesterMs] = useState(
    () => saved.testerMs ?? 450
  );
  const [brokenTst, setBrokenTst] = useState(
    () => saved.brokenTst ?? true
  );

  // VISION e PACKER são compras
  const [visionUnlocked, setVisionUnlocked] = useState(
    () => saved.visionUnlocked ?? false
  );
  const [visionMs, setVisionMs] = useState(
    () => saved.visionMs ?? 450
  );

  const [packerUnlocked, setPackerUnlocked] = useState(
    () => saved.packerUnlocked ?? false
  );
  const [packerMs, setPackerMs] = useState(
    () => saved.packerMs ?? 450
  );

  /* Esteira automática */
  const [autoUnlocked, setAutoUnlocked] = useState(
    () => saved.autoUnlocked ?? false
  );
  const [autoConfigured, setAutoConfigured] = useState(
    () => saved.autoConfigured ?? false
  );
  const [beltMs, setBeltMs] = useState(() => saved.beltMs ?? 1200);

  /* Código (mini-DSL) */
  const [asmCode, setAsmCode] = useState(
    () =>
      saved.asmCode ??
      `# ASSEMBLER (quebrada)\n# Escreva UMA linha:\n# process_raw(450)\n`
  );
  const [painterCode, setPainterCode] = useState(
    () =>
      saved.painterCode ??
      `# PAINTER (quebrada)\n# Escreva UMA linha:\n# paint(450)\n`
  );
  const [testerCode, setTesterCode] = useState(
    () =>
      saved.testerCode ??
      `# TESTER (quebrada)\n# Escreva UMA linha:\n# test(450)\n`
  );
  const [visionCode, setVisionCode] = useState(
    () =>
      saved.visionCode ??
      `# VISION (bloqueada até comprar)\n# Escreva UMA linha:\n# inspect(450)\n`
  );
  const [packerCode, setPackerCode] = useState(
    () =>
      saved.packerCode ??
      `# PACKER (bloqueada até comprar)\n# Escreva UMA linha:\n# pack(450)\n`
  );
  const [beltCode, setBeltCode] = useState(
    () =>
      saved.beltCode ??
      `# CONVEYOR (Esteira Automática)\n# Ex.: spawn(3500)  # 1 peça / 3,5s\n`
  );

  const [asmErr, setAsmErr] = useState("");
  const [painterErr, setPainterErr] = useState("");
  const [testerErr, setTesterErr] = useState("");
  const [visionErr, setVisionErr] = useState("");
  const [packerErr, setPackerErr] = useState("");
  const [beltErr, setBeltErr] = useState("");

  /* Desbloqueios de linguagem */
  const [unlocks, setUnlocks] = useState(
    () => saved.unlocks ?? { if: false, else: false, while: false }
  );

  /* Defeitos ativos */
  const [defAsm, setDefAsm] = useState(() => saved.defAsm || null);
  const [defPnt, setDefPnt] = useState(() => saved.defPnt || null);
  const [defTst, setDefTst] = useState(() => saved.defTst || null);
  const [defVis, setDefVis] = useState(() => saved.defVis || null);
  const [defPkg, setDefPkg] = useState(() => saved.defPkg || null);

  /* Métricas */
  const speedPx = useMemo(
    () => SPEED_BASE + speedLvl * 60,
    [speedLvl]
  );
  const sensorBonus = useMemo(
    () => 0.1 + 0.05 * sensorLvl,
    [sensorLvl]
  );
  const durFactor = useMemo(
    () => Math.max(0.4, 1 - 0.06 * optLvl),
    [optLvl]
  );
  const maxItemsCap = useMemo(
    () => 12 + 4 * storageLvl,
    [storageLvl]
  );

  const [throughput, setThroughput] = useState(0);
  const [packedCount, setPackedCount] = useState(
    () => saved.packedCount ?? 0
  );
  const [peakCoins, setPeakCoins] = useState(
    () => saved.peakCoins ?? 0
  );

  /* Desafios */
  const [ch1Done, setCh1Done] = useState(
    () => saved.ch1Done ?? false
  );
  const [ch2Done, setCh2Done] = useState(
    () => saved.ch2Done ?? false
  );
  const [ch3Done, setCh3Done] = useState(
    () => saved.ch3Done ?? false
  );
  const noDefectStartRef = useRef(0);

  /* LOG */
  const [log, setLog] = useState([]);
  const push = (msg) =>
    setLog((ls) => [{ id: Date.now() + Math.random(), msg }, ...ls].slice(0, 160));

  /* Timers */
  const lastTsRef = useRef(0);
  const rafRef = useRef(null);
  const lastManualRef = useRef(0);
  const lastAutoSpawnRef = useRef(0);
  const defectTimerRef = useRef(0);

  /* ====== PESQUISA (Tech Tree) ====== */
  const [research, setResearch] = useState(
    () =>
      saved.research || {
        logic: false,
        selection: false,
        loops: false,
        paintPremium: false,
        visionQ: false,
        autoAdjust: false,
        analytics: false,
      }
  );

  /* Receitas desbloqueadas e seleção ativa */
  const [ownedRecipes, setOwnedRecipes] = useState(
    () => saved.ownedRecipes || { primer: true, red: false, blue: false }
  );
  const [activeRecipe, setActiveRecipe] = useState(
    () => saved.activeRecipe || "primer"
  );

  /* Persistência */
  useEffect(() => {
    saveAll({
      screen,
      playerName,
      tab,
      seenTutorial,
      coins,
      speedLvl,
      sensorLvl,
      optLvl,
      stbActiveUntil,
      stbCooldownUntil,
      storageLvl,
      maintLvl,
      bufferCooldownUntil,
      brokenAsm,
      asmMs,
      painterUnlocked,
      painterMs,
      brokenPnt,
      testerUnlocked,
      testerMs,
      brokenTst,
      visionUnlocked,
      visionMs,
      packerUnlocked,
      packerMs,
      autoUnlocked,
      autoConfigured,
      beltMs,
      asmCode,
      painterCode,
      testerCode,
      visionCode,
      packerCode,
      beltCode,
      packedCount,
      unlocks,
      peakCoins,
      defAsm,
      defPnt,
      defTst,
      defVis,
      defPkg,
      ch1Done,
      ch2Done,
      ch3Done,
      research,
      ownedRecipes,
      activeRecipe,
    });
  }, [
    screen,
    playerName,
    tab,
    seenTutorial,
    coins,
    speedLvl,
    sensorLvl,
    optLvl,
    stbActiveUntil,
    stbCooldownUntil,
    storageLvl,
    maintLvl,
    bufferCooldownUntil,
    brokenAsm,
    asmMs,
    painterUnlocked,
    painterMs,
    brokenPnt,
    testerUnlocked,
    testerMs,
    brokenTst,
    visionUnlocked,
    visionMs,
    packerUnlocked,
    packerMs,
    autoUnlocked,
    autoConfigured,
    beltMs,
    asmCode,
    painterCode,
    testerCode,
    visionCode,
    packerCode,
    beltCode,
    packedCount,
    unlocks,
    peakCoins,
    defAsm,
    defPnt,
    defTst,
    defVis,
    defPkg,
    ch1Done,
    ch2Done,
    ch3Done,
    research,
    ownedRecipes,
    activeRecipe,
  ]);

  /* ===== Helpers genéricos ===== */
  const nowPerf = () => performance.now();
  const rand = (a, b) => a + Math.random() * (b - a);
  const capLeft = () => Math.max(0, maxItemsCap - items.length);

  const duration = (base, ok) => {
    const baseAdj = ok ? base : Math.max(base, 500);
    return Math.max(50, baseAdj * durFactor);
  };

  const isOk = (ms, defect) => {
    if (performance.now() < stbActiveUntil) return true;
    if (!defect) return true;
    // tolerância da pesquisa
    if (research.autoAdjust) {
      try {
        if (defect.name === "Fino ajuste") {
          if (ms >= 290 && ms <= 410) return true;
        }
        if (defect.name === "Calibração fina") {
          if (ms >= 330 && ms <= 450) return true;
        }
        if (defect.name === "Secagem rápida") {
          if (ms <= 550) return true;
        }
        if (defect.name === "Tinta espessa") {
          if (ms >= 350) return true;
        }
      } catch {}
    }
    return defect.ok(ms);
  };

  function finalize(id, ok) {
    setItems((curr) =>
      curr.map((c) => {
        if (c.id !== id) return c;
        if (!ok) return c;
        return {
          ...c,
          stage: nextStage(c.stage),
          transforms: (c.transforms || 0) + 1,
        };
      })
    );
  }

  function spawnItem(allowed = capLeft()) {
    if (allowed <= 0) return;
    setItems((prev) => [
      ...prev,
      {
        id: performance.now() + Math.random(),
        x: -40,
        stage: "raw",
        transforms: 0,
        prevX: -999,
        sensorMask: 0,
      },
    ]);
  }

  // Defeitos só após consertar as 3 primeiras
  function rotateDefects(now = performance.now()) {
    if (now < stbActiveUntil) {
      setDefAsm(null);
      setDefPnt(null);
      setDefTst(null);
      setDefVis(null);
      setDefPkg(null);
      push("Estabilizador ativo: defeitos desativados.");
      return;
    }

    const coreReady = !brokenAsm && !brokenPnt && !brokenTst;
    if (!coreReady) {
      setDefAsm(null);
      setDefPnt(null);
      setDefTst(null);
      setDefVis(null);
      setDefPkg(null);
      return;
    }

    const baseNoDef = 0.25;
    const extra = Math.min(0.6, 0.1 * maintLvl);
    const noDefProb = Math.min(0.85, baseNoDef + extra);

    const pickMaybe = (arr, canUse) => {
      if (!canUse) return null;
      if (Math.random() < noDefProb) return null;
      return arr[Math.floor(Math.random() * arr.length)];
    };

    setDefAsm(pickMaybe(ASM_DEFECTS, !brokenAsm));
    setDefPnt(pickMaybe(PNT_DEFECTS, painterUnlocked && !brokenPnt));
    setDefTst(pickMaybe(TST_DEFECTS, testerUnlocked && !brokenTst));
    setDefVis(pickMaybe(VIS_DEFECTS, visionUnlocked));
    setDefPkg(pickMaybe(PKG_DEFECTS, packerUnlocked));

    push("Condições de operação mudaram — verifique avisos.");
  }

  /* ===== Manual debug ===== */
  const canManual =
    nowPerf() - lastManualRef.current > MANUAL_COOLDOWN_MS;
  const manualCooldownLeft = Math.max(
    0,
    MANUAL_COOLDOWN_MS - (nowPerf() - lastManualRef.current)
  );
  function manualDebugSpawn() {
    const now = nowPerf();
    if (now - lastManualRef.current < MANUAL_COOLDOWN_MS) return;
    lastManualRef.current = now;
    spawnItem(capLeft());
  }

  /* ===== Buffer habilidade ===== */
  const nowTs = nowPerf();
  const bufferReady = nowTs >= bufferCooldownUntil;
  const bufferCdLeft = Math.max(0, bufferCooldownUntil - nowTs);
  function activateBuffer() {
    if (!bufferReady) {
      push(`Buffer em recarga: ${Math.ceil(bufferCdLeft / 1000)}s`);
      return;
    }
    const room = capLeft();
    if (room <= 0) {
      push("Capacidade cheia. Aprimore Armazenagem para mais itens.");
      return;
    }
    const qty = Math.min(BUFFER_BURST_COUNT, room);
    for (let i = 0; i < qty; i++) spawnItem(1);
    setBufferCooldownUntil(nowPerf() + BUFFER_COOLDOWN_MS);
    push(`Buffer: +${qty} peça(s) na linha!`);
  }

  /* ===== Loja: preços / compras ===== */
  const costSpeed = Math.ceil(10 * Math.pow(1.35, speedLvl));
  const costSensor = Math.ceil(8 * Math.pow(1.5, sensorLvl));
  const costOpt = Math.ceil(12 * Math.pow(1.6, optLvl));
  const costStb = 12;
  const costStorage = Math.ceil(10 * Math.pow(1.55, storageLvl));
  const costMaint = Math.ceil(14 * Math.pow(1.5, maintLvl));

  const buySpeed = () => {
    if (!canAfford(coins, costSpeed))
      return push(
        `Falta moeda: tem ${fmt(coins)}, precisa ${costSpeed}.`
      );
    setCoins((v) => pay(v, costSpeed));
    setSpeedLvl((l) => l + 1);
    push("Velocidade +1.");
  };

  const buyAutoBelt = () => {
    const cost = 5;
    if (autoUnlocked) return;
    if (!canAfford(coins, cost))
      return push(`Falta moeda: tem ${fmt(coins)}, precisa ${cost}.`);
    setCoins((v) => pay(v, cost));
    setAutoUnlocked(true);
    push("Esteira Automática comprada!");
  };

  // VISION e PACKER permanecem compras
  const buyVision = () => {
    const cost = 25;
    if (visionUnlocked) return;
    const coreReady =
      !brokenAsm &&
      !brokenPnt &&
      !brokenTst &&
      painterUnlocked &&
      testerUnlocked;
    if (!coreReady)
      return push(
        "Conserte ASSEMBLER, PAINTER e TESTER primeiro."
      );
    if (!canAfford(coins, cost))
      return push(`Falta moeda: tem ${fmt(coins)}, precisa ${cost}.`);
    setCoins((v) => pay(v, cost));
    setVisionUnlocked(true);
    push("VISION desbloqueada! Comando: inspect(ms).");
  };

  const buyPacker = () => {
    const cost = 20;
    if (packerUnlocked) return;
    if (!visionUnlocked)
      return push("Desbloqueie VISION primeiro.");
    if (!canAfford(coins, cost))
      return push(`Falta moeda: tem ${fmt(coins)}, precisa ${cost}.`);
    setCoins((v) => pay(v, cost));
    setPackerUnlocked(true);
    push("PACKER desbloqueado! Comando: pack(ms).");
  };

  const buySensor = () => {
    if (!canAfford(coins, costSensor))
      return push(
        `Falta moeda: tem ${fmt(
          coins
        )}, precisa ${costSensor}.`
      );
    setCoins((v) => pay(v, costSensor));
    setSensorLvl((l) => l + 1);
    push(
      `Sensores+ nível ${
        sensorLvl + 1
      }: bônus de sensor agora ${fmt(0.1 + 0.05 * (sensorLvl + 1))}.`
    );
  };

  const buyOpt = () => {
    if (!canAfford(coins, costOpt))
      return push(
        `Falta moeda: tem ${fmt(coins)}, precisa ${costOpt}.`
      );
    setCoins((v) => pay(v, costOpt));
    setOptLvl((l) => l + 1);
    push(
      `Otimizador nível ${
        optLvl + 1
      }: tempos x${Math.max(0.4, 1 - 0.06 * (optLvl + 1)).toFixed(
        2
      )}.`
    );
  };

  const activateStabilizer = () => {
    const now = nowPerf();
    if (now < stbActiveUntil)
      return push("Já está ativo.");
    if (now < stbCooldownUntil)
      return push(
        `Em recarga ${Math.ceil(
          (stbCooldownUntil - now) / 1000
        )}s.`
      );
    if (!canAfford(coins, costStb))
      return push(
        `Falta moeda: tem ${fmt(coins)}, precisa ${costStb}.`
      );
    setCoins((v) => pay(v, costStb));
    setStbActiveUntil(now + 60000);
    setStbCooldownUntil(now + 120000);
    setDefAsm(null);
    setDefPnt(null);
    setDefTst(null);
    setDefVis(null);
    setDefPkg(null);
    push("Estabilizador ligado por 60s. Defeitos desativados!");
  };

  const buyStorage = () => {
    if (!canAfford(coins, costStorage))
      return push(
        `Falta moeda: tem ${fmt(
          coins
        )}, precisa ${costStorage}.`
      );
    setCoins((v) => pay(v, costStorage));
    setStorageLvl((l) => l + 1);
    push(
      `Armazenagem nível ${
        storageLvl + 1
      }: cap agora ${12 + 4 * (storageLvl + 1)}.`
    );
  };

  const buyMaint = () => {
    if (!canAfford(coins, costMaint))
      return push(
        `Falta moeda: tem ${fmt(coins)}, precisa ${costMaint}.`
      );
    setCoins((v) => pay(v, costMaint));
    setMaintLvl((l) => l + 1);
    push(
      `Robô de Manutenção nível ${
        maintLvl + 1
      }: mais chance de não ter defeitos.`
    );
  };

  /* ===== PESQUISAS (Tech Tree) ===== */
  const ResearchCatalog = [
    {
      key: "logic",
      label: "Fundamentos de Lógica (libera if)",
      cost: 12,
      req: () => true,
    },
    {
      key: "selection",
      label: "Estruturas de Seleção (libera else)",
      cost: 18,
      req: () => research.logic,
    },
    {
      key: "loops",
      label: "Laços Controlados (libera while)",
      cost: 25,
      req: () => research.selection,
    },
    {
      key: "paintPremium",
      label: "Tintas Premium (receitas Vermelho/Metálico)",
      cost: 20,
      req: () => painterUnlocked && !brokenPnt,
    },
    {
      key: "visionQ",
      label: "Inspeção Avançada (mostrar Q)",
      cost: 15,
      req: () => visionUnlocked,
    },
    {
      key: "autoAdjust",
      label: "Auto-Ajuste (tolerância a defeitos)",
      cost: 24,
      req: () => testerUnlocked && !brokenTst,
    },
    {
      key: "analytics",
      label: "Análise de Linha (métricas)",
      cost: 16,
      req: () => true,
    },
  ];

  const buyResearch = (key, cost) => {
    if (research[key]) return;
    if (!canAfford(coins, cost))
      return push(`Falta moeda: precisa ${cost}.`);
    const node = ResearchCatalog.find((r) => r.key === key);
    if (node && !node.req()) return push("Requisitos não atendidos.");
    setCoins((v) => pay(v, cost));
    setResearch((r) => ({ ...r, [key]: true }));
    if (key === "logic") setUnlocks((u) => ({ ...u, if: true }));
    if (key === "selection")
      setUnlocks((u) => ({ ...u, else: true }));
    if (key === "loops")
      setUnlocks((u) => ({ ...u, while: true }));
    push(`Pesquisa concluída: ${node?.label || key}`);
  };

  /* ===== Receitas: compra & seleção ===== */
  function buyRecipe(key) {
    const rec = PAINT_RECIPES[key];
    if (!rec) return;
    if (ownedRecipes[key]) return;
    if (key !== "primer" && !research.paintPremium)
      return push("Pesquise 'Tintas Premium' para esta receita.");
    if (!canAfford(coins, rec.cost))
      return push(`Falta moeda: precisa ${rec.cost}.`);
    setCoins((v) => pay(v, rec.cost));
    setOwnedRecipes((or) => ({ ...or, [key]: true }));
    push(`Receita adquirida: ${rec.name}`);
  }

  function selectRecipe(key) {
    if (!ownedRecipes[key]) return push("Compre a receita primeiro.");
    setActiveRecipe(key);
  }

  /* ===== Mini-DSL ===== */
  function featureCheck(text, where) {
    const hasIf = /\bif\b/.test(text);
    const hasElse = /\belse\b/.test(text);
    const hasWhile = /\bwhile\b/.test(text);
    if (hasWhile && !unlocks.while)
      throw new Error(`${where}: 'while' ainda não foi desbloqueado.`);
    if (hasElse && !unlocks.else)
      throw new Error(`${where}: 'else' ainda não foi desbloqueado.`);
    if (hasIf && !unlocks.if)
      throw new Error(`${where}: 'if' ainda não foi desbloqueado.`);
  }

  function parse1(re, txt, hint) {
    const m = re.exec(txt);
    if (!m) throw new Error(hint);
    return Number(m[2]);
  }

  const parseProcessRaw = (t) =>
    parse1(
      /(^|[\r\n])\s*process_raw\(\s*(\d+)\s*\)\s*($|[\r\n])/i,
      t,
      "Escreva uma linha: process_raw(450)"
    );
  const parsePaint = (t) =>
    parse1(
      /(^|[\r\n])\s*paint\(\s*(\d+)\s*\)\s*($|[\r\n])/i,
      t,
      "Escreva uma linha: paint(450)"
    );
  const parseTest = (t) =>
    parse1(
      /(^|[\r\n])\s*test\(\s*(\d+)\s*\)\s*($|[\r\n])/i,
      t,
      "Escreva uma linha: test(450)"
    );
  const parseInspect = (t) =>
    parse1(
      /(^|[\r\n])\s*inspect\(\s*(\d+)\s*\)\s*($|[\r\n])/i,
      t,
      "Escreva uma linha: inspect(450)"
    );
  const parsePack = (t) =>
    parse1(
      /(^|[\r\n])\s*pack\(\s*(\d+)\s*\)\s*($|[\r\n])/i,
      t,
      "Escreva uma linha: pack(450)"
    );
  const parseSpawn = (t) =>
    parse1(
      /(^|[\r\n])\s*spawn\(\s*(\d+)\s*\)\s*($|[\r\n])/i,
      t,
      "Escreva uma linha: spawn(3500)"
    );

  function compileAssembler() {
    try {
      featureCheck(asmCode, "ASSEMBLER");
      const ms = parseProcessRaw(asmCode);
      setAsmMs(ms);
      setAsmErr("");
      push(`ASSEMBLER OK (process_raw(${ms}))`);
    } catch (e) {
      setAsmErr(String(e?.message || e));
    }
  }

  function fixAssembler() {
    try {
      featureCheck(asmCode, "ASSEMBLER");
      const ms = parseProcessRaw(asmCode);
      if (ms < 300 || ms > 600)
        return push("Para consertar use 300–600 ms.");
      const cost = 10;
      if (!canAfford(coins, cost))
        return push(
          `Moedas insuficientes: ${fmt(coins)}<${cost}.`
        );
      setCoins((v) => pay(v, cost));
      setAsmMs(ms);
      setBrokenAsm(false);
      push("ASSEMBLER consertada!");
    } catch (e) {
      setAsmErr(String(e?.message || e));
    }
  }

  function compilePainter() {
    try {
      featureCheck(painterCode, "PAINTER");
      const ms = parsePaint(painterCode);
      setPainterMs(ms);
      setPainterErr("");
      push(`PAINTER OK (paint(${ms}))`);
    } catch (e) {
      setPainterErr(String(e?.message || e));
    }
  }

  function fixPainter() {
    try {
      featureCheck(painterCode, "PAINTER");
      const ms = parsePaint(painterCode);
      if (ms < 300 || ms > 600)
        return push(
          "Para consertar PAINTER use 300–600 ms."
        );
      const cost = 10;
      if (!canAfford(coins, cost))
        return push(
          `Moedas insuficientes: ${fmt(coins)}<${cost}.`
        );
      setCoins((v) => pay(v, cost));
      setPainterMs(ms);
      setBrokenPnt(false);
      push("PAINTER consertada!");
    } catch (e) {
      setPainterErr(String(e?.message || e));
    }
  }

  function compileTester() {
    try {
      featureCheck(testerCode, "TESTER");
      const ms = parseTest(testerCode);
      setTesterMs(ms);
      setTesterErr("");
      push(`TESTER OK (test(${ms}))`);
    } catch (e) {
      setTesterErr(String(e?.message || e));
    }
  }

  function fixTester() {
    try {
      featureCheck(testerCode, "TESTER");
      const ms = parseTest(testerCode);
      if (ms < 300 || ms > 600)
        return push(
          "Para consertar TESTER use 300–600 ms."
        );
      const cost = 10;
      if (!canAfford(coins, cost))
        return push(
          `Moedas insuficientes: ${fmt(coins)}<${cost}.`
        );
      setCoins((v) => pay(v, cost));
      setTesterMs(ms);
      setBrokenTst(false);
      push("TESTER consertado!");
    } catch (e) {
      setTesterErr(String(e?.message || e));
    }
  }

  function compileVision() {
    try {
      featureCheck(visionCode, "VISION");
      const ms = parseInspect(visionCode);
      setVisionMs(ms);
      setVisionErr("");
      push(`VISION OK (inspect(${ms}))`);
    } catch (e) {
      setVisionErr(String(e?.message || e));
    }
  }

  function compilePacker() {
    try {
      featureCheck(packerCode, "PACKER");
      const ms = parsePack(packerCode);
      setPackerMs(ms);
      setPackerErr("");
      push(`PACKER OK (pack(${ms}))`);
    } catch (e) {
      setPackerErr(String(e?.message || e));
    }
  }

  function compileBelt() {
    try {
      featureCheck(beltCode, "CONVEYOR");
      const ms = parseSpawn(beltCode);
      setBeltMs(ms);
      setBeltErr("");
      push(`CONVEYOR OK (spawn(${ms}))`);
    } catch (e) {
      setBeltErr(String(e?.message || e));
    }
  }

  function activateAutoBelt() {
    if (!autoUnlocked)
      return push("Compre a Esteira Automática (5 moedas).");
    try {
      featureCheck(beltCode, "CONVEYOR");
      const ms = parseSpawn(beltCode);
      setBeltMs(ms);
      setAutoConfigured(true);
      push("Esteira automática ativada!");
    } catch (e) {
      setBeltErr(String(e?.message || e));
    }
  }

  /* ===== Desbloqueios automáticos ===== */
  function checkAutoUnlocks() {
    setUnlocks((u) => {
      let nu = { ...u };
      let ch = false;
      if (!nu.if && packedCount >= 10) {
        nu.if = true;
        push("Desbloqueado: if");
        ch = true;
      }
      if (!nu.else && packedCount >= 30) {
        nu.else = true;
        push("Desbloqueado: else");
        ch = true;
      }
      if (!nu.while && peakCoins >= 80) {
        nu.while = true;
        push("Desbloqueado: while");
        ch = true;
      }
      return ch ? nu : u;
    });
  }

  /* ===== Qualidade (VISION) ===== */
  function scoreQuality(paintMs, testMs, recipeKey, rs) {
    const rec = PAINT_RECIPES[recipeKey] || PAINT_RECIPES.primer;
    const [min, max] = rec.window;
    const center = rec.center;
    const tight = rec.tight;

    // Parte 1: janela da pintura
    let paintScore = 0;
    if (paintMs >= min && paintMs <= max) {
      paintScore =
        Math.abs(paintMs - center) <= tight ? 2 : 1; // 2 → perfeito (Q4), 1 → bom (Q3)
    } else {
      if (
        rs.autoAdjust &&
        Math.abs(paintMs - center) <= tight + 30
      )
        paintScore = 1;
      else paintScore = 0;
    }

    // Parte 2: teste
    let testScore = 0;
    if (testMs >= 360 && testMs <= 480) testScore = 1;
    if (Math.abs(testMs - 420) <= 10) testScore = 2;

    const sum = paintScore + testScore; // 0..4
    if (sum >= 4) return "Q4";
    if (sum === 3) return "Q3";
    if (sum === 2) return "Q2";
    return "Q1";
  }

  /* ===== Loop principal ===== */
  useEffect(() => {
    if (screen !== "game") return;
    const loop = (ts) => {
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;
      const now = performance.now();

      setPeakCoins((p) => Math.max(p, coins));

      // Rotação de defeitos
      if (!defectTimerRef.current)
        defectTimerRef.current = now + rand(35000, 55000);
      if (now > defectTimerRef.current) {
        rotateDefects(now);
        defectTimerRef.current = now + rand(35000, 55000);
      }

      // Janela sem defeitos para desafio
      const hasAnyDef =
        !!defAsm ||
        !!defPnt ||
        !!defTst ||
        !!defVis ||
        !!defPkg;
      if (now < stbActiveUntil) {
        if (noDefectStartRef.current === 0)
          noDefectStartRef.current = now;
      } else {
        if (hasAnyDef) noDefectStartRef.current = 0;
        else if (noDefectStartRef.current === 0)
          noDefectStartRef.current = now;
      }
      if (
        !ch2Done &&
        noDefectStartRef.current > 0 &&
        now - noDefectStartRef.current >= NO_DEFECT_GOAL_MS
      ) {
        setCh2Done(true);
        setCoins((v) => roundMoney(v + 12));
        push("Desafio: 45s sem defeitos — +12 moedas!");
      }

      // Mover itens + sensores
      setItems((prev) => {
        const zones = STATIONS.map((s) => ({
          l: s.x - 50,
          r: s.x + 50,
        }));
        const next = prev.map((p) => ({ ...p, prevX: p.x }));
        for (const it of next) {
          if (it.holdUntil && now >= it.holdUntil)
            it.holdUntil = undefined;
          if (it.holdUntil && now - it.holdUntil > 10000)
            it.holdUntil = undefined;
          if (!it.holdUntil) it.x += speedPx * dt;

          for (let zi = 0; zi < zones.length; zi++) {
            const z = zones[zi];
            if ((it.prevX ?? -999) < z.l && it.x >= z.l) {
              const mask = it.sensorMask ?? 0;
              const bit = 1 << zi;
              if ((mask & bit) === 0) {
                it.sensorMask = mask | bit;
                setCoins((v) =>
                  roundMoney(v + sensorBonus)
                );
              }
            }
          }
        }

        // Saída da esteira → dinheiro
        let removed = 0,
          totalGain = 0;
        const kept = next.filter((it) => {
          if (it.x <= WIDTH + 80) return true;
          removed += 1;
          const transformsBonus = 0.3 * (it.transforms || 0);
          const qualityBonus =
            QUALITY_BONUS[it.q || "Q1"] || 0;
          const recipeBonus =
            it.paintRecipeKey &&
            PAINT_RECIPES[it.paintRecipeKey]
              ? PAINT_RECIPES[it.paintRecipeKey].bonus ||
                0
              : 0;
          totalGain +=
            0.5 + transformsBonus + qualityBonus + recipeBonus;
          return false;
        });
        if (removed > 0) {
          setCoins((v) => roundMoney(v + totalGain));
          setPackedCount((n) => {
            const nn = n + removed;
            if (!ch1Done && nn >= 15) {
              setCh1Done(true);
              setCoins((v2) =>
                roundMoney(v2 + 10)
              );
              push("Desafio: 15 caixas — +10 moedas!");
            }
            return nn;
          });
        }
        return kept;
      });

      // Processamento por estação
      setItems((prev) => {
        const next = prev.map((p) => ({ ...p }));
        const zones = STATIONS.map((s) => ({
          l: s.x - 50,
          r: s.x + 50,
        }));
        const busy = [...busyUntil];

        for (const it of next) {
          const idx = zones.findIndex(
            (z) => it.x >= z.l && it.x <= z.r
          );
          if (idx === -1) continue;

          // ASSEMBLER (idx 0) — raw -> asm
          if (idx === 0 && it.stage === "raw") {
            if (brokenAsm) continue;
            if (now < busy[idx]) continue;

            const base = asmMs;
            const ok = isOk(base, defAsm);
            const dur = duration(base, ok);

            it.holdUntil = now + dur;
            busy[idx] = now + dur;
            setTimeout(
              () => finalize(it.id, ok),
              dur + 10
            );
          }

          // PAINTER (idx 1) — asm -> paint
          if (
            idx === 1 &&
            painterUnlocked &&
            it.stage === "asm"
          ) {
            if (brokenPnt) continue;
            if (now < busy[idx]) continue;

            const base = painterMs;
            const ok = isOk(base, defPnt);
            const dur = duration(base, ok);

            it.holdUntil = now + dur;
            busy[idx] = now + dur;
            if (!it.paintRecipeKey)
              it.paintRecipeKey = activeRecipe;

            setTimeout(
              () => finalize(it.id, ok),
              dur + 10
            );
          }

          // TESTER (idx 2) — paint -> tst
          if (
            idx === 2 &&
            testerUnlocked &&
            it.stage === "paint"
          ) {
            if (brokenTst) continue;
            if (now < busy[idx]) continue;

            const base = testerMs;
            const ok = isOk(base, defTst);
            const dur = duration(base, ok);

            it.holdUntil = now + dur;
            busy[idx] = now + dur;
            setTimeout(
              () => finalize(it.id, ok),
              dur + 10
            );
          }

          // VISION (idx 3) — tst -> insp (+Q)
          if (
            idx === 3 &&
            visionUnlocked &&
            it.stage === "tst"
          ) {
            if (now < busy[idx]) continue;

            const base = visionMs;
            const ok = isOk(base, defVis);
            const dur = duration(base, ok);

            it.holdUntil = now + dur;
            busy[idx] = now + dur;
            setTimeout(() => {
              setItems((curr) =>
                curr.map((c) => {
                  if (c.id !== it.id) return c;
                  if (!ok) return c;
                  const q = scoreQuality(
                    painterMs,
                    testerMs,
                    c.paintRecipeKey,
                    research
                  );
                  return {
                    ...c,
                    stage: nextStage(c.stage),
                    transforms: (c.transforms || 0) + 1,
                    q,
                  };
                })
              );
              if (!ok)
                push(
                  "VISION: defeito ativo — ajuste o ms conforme o aviso."
                );
            }, dur + 10);
          }

          // PACKER (idx 4) — insp -> pkg
          if (
            idx === 4 &&
            packerUnlocked &&
            it.stage === "insp"
          ) {
            if (now < busy[idx]) continue;

            const base = packerMs;
            const ok = isOk(base, defPkg);
            const dur = duration(base, ok);

            it.holdUntil = now + dur;
            busy[idx] = now + dur;
            setTimeout(
              () => finalize(it.id, ok),
              dur + 10
            );
          }
        }

        setBusyUntil(busy);
        return next;
      });

      // Auto-spawn
      if (autoUnlocked && autoConfigured) {
        if (now - lastAutoSpawnRef.current > beltMs) {
          lastAutoSpawnRef.current = now;
          spawnItem(capLeft());
        }
      }

      // Desafio pico
      if (!ch3Done && peakCoins >= 120) {
        setCh3Done(true);
        setCoins((v) => roundMoney(v + 15));
        push("Desafio: pico 120 moedas — +15!");
      }

      // Desbloqueios automáticos
      checkAutoUnlocks();

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    screen,
    speedPx,
    sensorBonus,
    durFactor,
    maxItemsCap,
    brokenAsm,
    brokenPnt,
    brokenTst,
    asmMs,
    painterUnlocked,
    painterMs,
    testerUnlocked,
    testerMs,
    visionUnlocked,
    visionMs,
    packerUnlocked,
    packerMs,
    autoUnlocked,
    autoConfigured,
    beltMs,
    coins,
    packedCount,
    defAsm,
    defPnt,
    defTst,
    defVis,
    defPkg,
    stbActiveUntil,
    ch1Done,
    ch2Done,
    ch3Done,
    peakCoins,
    activeRecipe,
    research,
  ]);

  /* ===== Render ===== */
  if (screen === "start") {
    const hasSave =
      (saved.coins ?? 0) > 0 ||
      saved.autoUnlocked ||
      saved.autoConfigured ||
      saved.speedLvl > 0 ||
      saved.packedCount > 0;
    return (
      <StartScreen
        playerName={playerName}
        setPlayerName={setPlayerName}
        onPlay={() => {
          setScreen("game");
          setTab("factory");
        }}
        onContinue={
          hasSave
            ? () => {
                setScreen("game");
                setTab(saved.tab || "factory");
              }
            : null
        }
        onNewGame={
          hasSave
            ? () => {
                const ok = confirm(
                  "Começar um novo jogo? Isso apaga o progresso atual."
                );
                if (!ok) return;
                localStorage.removeItem(LS_KEY);
                location.reload();
              }
            : null
        }
        hasSave={hasSave}
      />
    );
  }

  const now = nowPerf();
  const stbActive = now < stbActiveUntil;
  const stbCdLeft = Math.max(0, stbCooldownUntil - now);
  const stbActiveLeft = Math.max(0, stbActiveUntil - now);

  return (
    <div className="wrap">
      {/* HUD */}
      <div className="hud">
        <div className="badge">Moedas: {fmt(coins)}</div>
        <div className="badge">
          Caixas/s: {fmt(throughput)}
        </div>
        <div className="badge">
          Vel{" "}
          {(
            (SPEED_BASE + speedLvl * 60) /
            SPEED_BASE
          ).toFixed(1)}
          x
        </div>
        <div className="badge">
          {autoUnlocked
            ? autoConfigured
              ? "Esteira: AUTO"
              : "Esteira: programar"
            : "Esteira: MANUAL"}
        </div>
        <div className="badge">
          Entregues: {packedCount}
        </div>
        <div className="badge">
          Comandos: if:
          {unlocks.if ? "✔" : "—"} else:
          {unlocks.else ? "✔" : "—"} while:
          {unlocks.while ? "✔" : "—"}
        </div>
        <div className="badge">
          {stbActive
            ? `Estável ${Math.ceil(
                stbActiveLeft / 1000
              )}s`
            : stbCdLeft > 0
            ? `Recarga ${Math.ceil(
                stbCdLeft / 1000
              )}s`
            : "Estabilizador pronto"}
        </div>
        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            gap: 8,
          }}
        >
          <button
            className={`tabbtn ${
              tab === "factory" ? "active" : ""
            }`}
            onClick={() => setTab("factory")}
          >
            Linha
          </button>
          <button
            className={`tabbtn ${
              tab === "programs" ? "active" : ""
            }`}
            onClick={() => setTab("programs")}
          >
            Programar
          </button>
          <button
            className={`tabbtn ${
              tab === "shop" ? "active" : ""
            }`}
            onClick={() => setTab("shop")}
          >
            Loja
          </button>
          <button
            className={`tabbtn ${
              tab === "research" ? "active" : ""
            }`}
            onClick={() => setTab("research")}
          >
            Pesquisa
          </button>
          <button
            className={`tabbtn ${
              tab === "challenges" ? "active" : ""
            }`}
            onClick={() => setTab("challenges")}
          >
            Desafios
          </button>
          <button
            className={`tabbtn ${
              tab === "guide" ? "active" : ""
            }`}
            onClick={() => setTab("guide")}
          >
            Guia
          </button>
          <button
            className={`tabbtn ${
              tab === "goals" ? "active" : ""
            }`}
            onClick={() => setTab("goals")}
          >
            Objetivos
          </button>
        </div>
      </div>

      {/* Abas */}
      {tab === "factory" && (
        <FactoryPanel
          items={items}
          stations={STATIONS}
          brokenAsm={brokenAsm}
          painterUnlocked={painterUnlocked}
          testerUnlocked={testerUnlocked}
          visionUnlocked={visionUnlocked}
          packerUnlocked={packerUnlocked}
          brokenPnt={brokenPnt}
          brokenTst={brokenTst}
          canManual={canManual}
          manualCooldownLeft={manualCooldownLeft}
          onManual={manualDebugSpawn}
          defAsm={defAsm}
          defPnt={defPnt}
          defTst={defTst}
          defVis={defVis}
          defPkg={defPkg}
          bufferReady={bufferReady}
          bufferCdLeft={bufferCdLeft}
          onBuffer={activateBuffer}
          cap={maxItemsCap}
          showQ={research.visionQ}
        />
      )}

      {tab === "programs" && (
        <ProgramsPanel
          // ASM
          asmCode={asmCode}
          setAsmCode={setAsmCode}
          asmErr={asmErr}
          compileAssembler={compileAssembler}
          fixAssembler={fixAssembler}
          brokenAsm={brokenAsm}
          defAsm={defAsm}
          // PAINTER
          painterUnlocked={painterUnlocked}
          painterCode={painterCode}
          setPainterCode={setPainterCode}
          painterErr={painterErr}
          compilePainter={compilePainter}
          defPnt={defPnt}
          brokenPnt={brokenPnt}
          fixPainter={fixPainter}
          recipes={PAINT_RECIPES}
          ownedRecipes={ownedRecipes}
          activeRecipe={activeRecipe}
          selectRecipe={selectRecipe}
          buyRecipe={buyRecipe}
          paintPremium={research.paintPremium}
          // TESTER
          testerUnlocked={testerUnlocked}
          testerCode={testerCode}
          setTesterCode={setTesterCode}
          testerErr={testerErr}
          compileTester={compileTester}
          defTst={defTst}
          brokenTst={brokenTst}
          fixTester={fixTester}
          // VISION
          visionUnlocked={visionUnlocked}
          visionCode={visionCode}
          setVisionCode={setVisionCode}
          visionErr={visionErr}
          compileVision={compileVision}
          defVis={defVis}
          // PACKER
          packerUnlocked={packerUnlocked}
          packerCode={packerCode}
          setPackerCode={setPackerCode}
          packerErr={packerErr}
          compilePacker={compilePacker}
          defPkg={defPkg}
          // Esteira
          beltCode={beltCode}
          setBeltCode={setBeltCode}
          beltErr={beltErr}
          compileBelt={compileBelt}
          activateAutoBelt={activateAutoBelt}
          autoUnlocked={autoUnlocked}
          buyAutoBelt={buyAutoBelt}
          coins={coins}
          unlocks={unlocks}
        />
      )}

      {tab === "shop" && (
        <ShopPanel
          costSpeed={costSpeed}
          buySpeed={buySpeed}
          autoUnlocked={autoUnlocked}
          buyAutoBelt={buyAutoBelt}
          // visão/packer compras
          visionUnlocked={visionUnlocked}
          buyVision={buyVision}
          packerUnlocked={packerUnlocked}
          buyPacker={buyPacker}
          // upgrades
          sensorLvl={sensorLvl}
          costSensor={costSensor}
          buySensor={buySensor}
          sensorBonus={sensorBonus}
          optLvl={optLvl}
          costOpt={costOpt}
          buyOpt={buyOpt}
          durFactor={durFactor}
          stbActive={stbActive}
          stbCdLeft={stbCdLeft}
          activateStabilizer={activateStabilizer}
          costStb={costStb}
          storageLvl={storageLvl}
          costStorage={costStorage}
          buyStorage={buyStorage}
          cap={maxItemsCap}
          maintLvl={maintLvl}
          costMaint={costMaint}
          buyMaint={buyMaint}
          bufferReady={bufferReady}
          bufferCdLeft={bufferCdLeft}
          onBuffer={activateBuffer}
          // travas para compra da Vision
          brokenAsm={brokenAsm}
          brokenPnt={brokenPnt}
          brokenTst={brokenTst}
          painterUnlocked={painterUnlocked}
          testerUnlocked={testerUnlocked}
        />
      )}

      {tab === "research" && (
        <ResearchPanel
          coins={coins}
          research={research}
          catalog={ResearchCatalog}
          onBuy={buyResearch}
        />
      )}

      {tab === "challenges" && (
        <ChallengesPanel
          ch1Done={ch1Done}
          ch2Done={ch2Done}
          ch3Done={ch3Done}
          packedCount={packedCount}
          peakCoins={peakCoins}
          noDefMs={
            now < stbActiveUntil
              ? NO_DEFECT_GOAL_MS
              : noDefectStartRef.current
              ? now - noDefectStartRef.current
              : 0
          }
        />
      )}

      {tab === "guide" && (
        <GuidePanel unlocks={unlocks} research={research} />
      )}

      {tab === "goals" && (
        <GoalsPanel
          unlocks={unlocks}
          packedCount={packedCount}
          peakCoins={peakCoins}
          autoUnlocked={autoUnlocked}
          autoConfigured={autoConfigured}
          brokenAsm={brokenAsm}
          brokenPnt={brokenPnt}
          brokenTst={brokenTst}
          painterUnlocked={painterUnlocked}
          testerUnlocked={testerUnlocked}
          visionUnlocked={visionUnlocked}
          packerUnlocked={packerUnlocked}
          sensorLvl={sensorLvl}
          optLvl={optLvl}
          storageLvl={storageLvl}
          maintLvl={maintLvl}
          research={research}
        />
      )}

      {/* Tutorial de primeiros passos: aparece só na primeira vez */}
      {tutorialOpen && (
        <TutorialOverlay
          onClose={() => {
            setTutorialOpen(false);
            setSeenTutorial(true);
          }}
        />
      )}
    </div>
  );
}

/** ===== Subcomponentes ===== */
function StartScreen({
  playerName,
  setPlayerName,
  onPlay,
  onContinue,
  onNewGame,
  hasSave,
}) {
  return (
    <div className="startWrap">
      <div className="startCard">
        <div className="gameMark">IDLE FACTORY</div>
        <h1 className="title">Linha de Produção</h1>
        <p className="subtitle">
          Programe, conserte e ajuste o tempo das máquinas para
          fazer a fábrica rodar.
        </p>

        <label className="nameLabel" htmlFor="playerName">
          Seu nome (opcional)
        </label>
        <input
          id="playerName"
          value={playerName}
          onChange={(e) => setPlayerName(e.target.value)}
          className="nameInput"
          placeholder="ex.: Alex"
          maxLength={24}
        />

        <div className="startBtns">
          {hasSave && onContinue && (
            <button
              className="btn primary big"
              onClick={onContinue}
            >
              Continuar
            </button>
          )}
          <button className="btn ghost big" onClick={onPlay}>
            Jogar
          </button>
        </div>

        {hasSave && onNewGame && (
          <div className="startLinks">
            <button className="linkBtn" onClick={onNewGame}>
              Novo Jogo (apaga progresso)
            </button>
          </div>
        )}

        <div className="startFooter small">
          Ideia geral: você ajusta tempos (em milissegundos) nas
          máquinas com mini-comandos como{" "}
          <code>process_raw(450)</code>, <code>paint(450)</code>{" "}
          e <code>spawn(3500)</code>. A cada ajuste o fluxo muda, a
          produção muda e você vê na prática o efeito de tempo,
          sequências e lógica.
        </div>
      </div>
      <div className="startBG">
        <div className="belt hero" />
      </div>
    </div>
  );
}

function FactoryPanel({
  items,
  stations,
  brokenAsm,
  painterUnlocked,
  testerUnlocked,
  visionUnlocked,
  packerUnlocked,
  brokenPnt,
  brokenTst,
  canManual,
  manualCooldownLeft,
  onManual,
  defAsm,
  defPnt,
  defTst,
  defVis,
  defPkg,
  bufferReady,
  bufferCdLeft,
  onBuffer,
  cap,
  showQ,
}) {
  const seconds = (manualCooldownLeft / 1000).toFixed(1);
  return (
    <div className="panel">
      <h3 style={{ margin: "4px 0 10px" }}>
        Linha de Produção
      </h3>
      <div className="factory">
        <div className="belt" />
        {stations.map((s, i) => (
          <div
            key={i}
            className={`stationZone ${
              (i === 0 && brokenAsm) ||
              (i === 1 && brokenPnt) ||
              (i === 2 && brokenTst)
                ? "broken"
                : ""
            }`}
            style={{ left: s.x - 60 }}
          >
            <div className="stLabel">{s.kind}</div>
            {i === 0 && brokenAsm && (
              <div className="brokenTag">QUEBRADA</div>
            )}
            {i === 1 && painterUnlocked && brokenPnt && (
              <div className="brokenTag">QUEBRADA</div>
            )}
            {i === 2 && testerUnlocked && brokenTst && (
              <div className="brokenTag">QUEBRADA</div>
            )}

            {i === 0 && defAsm && !brokenAsm && (
              <div className="defectTag" title={defAsm.desc}>
                {defAsm.name}
              </div>
            )}
            {i === 1 &&
              painterUnlocked &&
              defPnt &&
              !brokenPnt && (
                <div
                  className="defectTag"
                  title={defPnt.desc}
                >
                  {defPnt.name}
                </div>
              )}
            {i === 2 &&
              testerUnlocked &&
              defTst &&
              !brokenTst && (
                <div
                  className="defectTag"
                  title={defTst.desc}
                >
                  {defTst.name}
                </div>
              )}
            {i === 3 && visionUnlocked && defVis && (
              <div className="defectTag" title={defVis.desc}>
                {defVis.name}
              </div>
            )}
            {i === 4 && packerUnlocked && defPkg && (
              <div className="defectTag" title={defPkg.desc}>
                {defPkg.name}
              </div>
            )}
          </div>
        ))}
        {/* Itens */}
        {items.map((it) => (
          <div
            key={it.id}
            className={`item ${stageClass(it.stage)}`}
            style={{ left: it.x }}
          >
            <div
              title={`${it.stage} • +${
                (it.transforms || 0) * 0.3
              }`}
            >
              {stageIcon(it.stage)}
            </div>
            {showQ && it.q && (
              <div className={`qBadge ${it.q}`}>{it.q}</div>
            )}
          </div>
        ))}
      </div>
      <div
        className="controls"
        style={{ gap: 8 }}
      >
        <button
          className="btn primary"
          onClick={onManual}
          disabled={!canManual}
        >
          DEBUG (Manual){" "}
          {canManual ? "" : ` ${seconds}s`}
        </button>
        <button
          className="btn"
          onClick={onBuffer}
          disabled={!bufferReady}
        >
          Buffer (×{BUFFER_BURST_COUNT}){" "}
          {bufferReady
            ? ""
            : ` ${Math.ceil(bufferCdLeft / 1000)}s`}
        </button>
        <span className="small">
          Capacidade: {cap} itens.
        </span>
      </div>
    </div>
  );
}

function ProgramsPanel({
  // ASM
  asmCode,
  setAsmCode,
  asmErr,
  compileAssembler,
  fixAssembler,
  brokenAsm,
  defAsm,
  // PAINTER
  painterUnlocked,
  painterCode,
  setPainterCode,
  painterErr,
  compilePainter,
  defPnt,
  brokenPnt,
  fixPainter,
  recipes,
  ownedRecipes,
  activeRecipe,
  selectRecipe,
  buyRecipe,
  paintPremium,
  // TESTER
  testerUnlocked,
  testerCode,
  setTesterCode,
  testerErr,
  compileTester,
  defTst,
  brokenTst,
  fixTester,
  // VISION
  visionUnlocked,
  visionCode,
  setVisionCode,
  visionErr,
  compileVision,
  defVis,
  // PACKER
  packerUnlocked,
  packerCode,
  setPackerCode,
  packerErr,
  compilePacker,
  defPkg,
  // Esteira
  beltCode,
  setBeltCode,
  beltErr,
  compileBelt,
  activateAutoBelt,
  autoUnlocked,
  buyAutoBelt,
  coins,
  unlocks,
}) {
  return (
    <div className="panel">
      <h3 style={{ margin: "4px 0 10px" }}>
        Programar
      </h3>

      <MachineEditor
        title="ASSEMBLER"
        subtitle="Escreva: process_raw(450) (300–600 ms p/ consertar)"
        code={asmCode}
        setCode={setAsmCode}
        err={asmErr}
        onCompile={compileAssembler}
        extraButton={
          brokenAsm
            ? {
                label: "Consertar (−10)",
                kind: "warn",
                onClick: fixAssembler,
              }
            : null
        }
        defect={defAsm}
      />

      {painterUnlocked && (
        <MachineEditor
          title="PAINTER"
          subtitle="Escreva: paint(450)"
          code={painterCode}
          setCode={setPainterCode}
          err={painterErr}
          onCompile={compilePainter}
          extraButton={
            brokenPnt
              ? {
                  label: "Consertar (−10)",
                  kind: "warn",
                  onClick: fixPainter,
                }
              : null
          }
          defect={defPnt}
        />
      )}

      {testerUnlocked && (
        <MachineEditor
          title="TESTER"
          subtitle="Escreva: test(450)"
          code={testerCode}
          setCode={setTesterCode}
          err={testerErr}
          onCompile={compileTester}
          extraButton={
            brokenTst
              ? {
                  label: "Consertar (−10)",
                  kind: "warn",
                  onClick: fixTester,
                }
              : null
          }
          defect={defTst}
        />
      )}

      {visionUnlocked && (
        <MachineEditor
          title="VISION (Inspeção)"
          subtitle="Escreva: inspect(450)"
          code={visionCode}
          setCode={setVisionCode}
          err={visionErr}
          onCompile={compileVision}
          defect={defVis}
        />
      )}

      {packerUnlocked && (
        <MachineEditor
          title="PACKER"
          subtitle="Escreva: pack(450)"
          code={packerCode}
          setCode={setPackerCode}
          err={packerErr}
          onCompile={compilePacker}
          defect={defPkg}
        />
      )}

      <div
        style={{
          border: "1px solid #1f2937",
          borderRadius: 12,
          overflow: "hidden",
          marginTop: 12,
        }}
      >
        <div
          style={{
            padding: "8px 10px",
            background: "#0b1220",
            borderBottom: "1px solid #162038",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>CONVEYOR (Esteira Automática)</div>
          <div className="small">
            {autoUnlocked
              ? "Comprada"
              : "Compre para ativar o spawn(ms)"}
          </div>
        </div>
        <textarea
          value={beltCode}
          onChange={(e) => setBeltCode(e.target.value)}
          spellCheck="false"
          className="dsl"
        />
        {beltErr && (
          <div
            style={{ color: "#ef4444", padding: "6px 10px" }}
          >
            Erro: {beltErr}
          </div>
        )}
        <div className="tools">
          <button className="btn" onClick={compileBelt}>
            Compilar
          </button>
          <button
            className="btn ghost"
            onClick={activateAutoBelt}
          >
            Diagnóstico/Ativar AUTO
          </button>
          {!autoUnlocked && (
            <button
              className="btn"
              onClick={buyAutoBelt}
            >
              Comprar Esteira (−5) — saldo: {fmt(coins)}
            </button>
          )}
          <div className="small">
            Ex.: <code>spawn(3500)</code> → 1 peça/3,5s
          </div>
        </div>

        <div
          className="small"
          style={{ opacity: 0.85, padding: "8px 10px" }}
        >
          <b>Desbloqueios:</b>
          <span>
            {" "}
            if {unlocks.if ? "✔" : "—"} ·
          </span>
          <span>
            {" "}
            else {unlocks.else ? "✔" : "—"} ·
          </span>
          <span>
            {" "}
            while {unlocks.while ? "✔" : "—"}
          </span>
        </div>
      </div>

      {paintPremium && (
        <div
          style={{
            marginTop: 12,
            border: "1px solid #1f2937",
            borderRadius: 12,
            padding: 10,
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            Receitas de Pintura
          </div>
          <div className="small" style={{ marginBottom: 6 }}>
            Escolha qual tinta a PAINTER está usando. Cada
            receita muda a janela ideal de tempo e o bônus.
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            {Object.values(recipes).map((r) => (
              <button
                key={r.key}
                className={`btn small ${
                  activeRecipe === r.key ? "primary" : "ghost"
                }`}
                onClick={() =>
                  ownedRecipes[r.key]
                    ? selectRecipe(r.key)
                    : buyRecipe(r.key)
                }
              >
                {ownedRecipes[r.key]
                  ? `Usar ${r.name}`
                  : `Comprar ${r.name} (−${r.cost})`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MachineEditor({
  title,
  subtitle,
  code,
  setCode,
  err,
  onCompile,
  extraButton,
  defect,
}) {
  return (
    <div
      style={{
        border: "1px solid #1f2937",
        borderRadius: 12,
        overflow: "hidden",
        marginBottom: 12,
      }}
    >
      <div
        style={{
          padding: "8px 10px",
          background: "#0b1220",
          borderBottom: "1px solid #162038",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>{title}</div>
        <div className="small">{subtitle}</div>
      </div>
      <textarea
        value={code}
        onChange={(e) => setCode(e.target.value)}
        spellCheck="false"
        className="dsl"
      />
      {err && (
        <div
          style={{ color: "#ef4444", padding: "6px 10px" }}
        >
          Erro: {err}
        </div>
      )}
      {defect && (
        <div className="defectHint">
          <b>Defeito:</b> {defect.name} —{" "}
          <span className="small">{defect.desc}</span>
        </div>
      )}
      <div className="tools">
        <button className="btn" onClick={onCompile}>
          Compilar
        </button>
        {extraButton && (
          <button
            className={`btn ${
              extraButton.kind === "warn" ? "warn" : ""
            }`}
            onClick={extraButton.onClick}
          >
            {extraButton.label}
          </button>
        )}
      </div>
    </div>
  );
}

function ShopPanel({
  costSpeed,
  buySpeed,
  autoUnlocked,
  buyAutoBelt,
  visionUnlocked,
  buyVision,
  packerUnlocked,
  buyPacker,
  sensorLvl,
  costSensor,
  buySensor,
  sensorBonus,
  optLvl,
  costOpt,
  buyOpt,
  durFactor,
  stbActive,
  stbCdLeft,
  activateStabilizer,
  costStb,
  storageLvl,
  costStorage,
  buyStorage,
  cap,
  maintLvl,
  costMaint,
  buyMaint,
  bufferReady,
  bufferCdLeft,
  onBuffer,
  brokenAsm,
  brokenPnt,
  brokenTst,
  painterUnlocked,
  testerUnlocked,
}) {
  const Card = ({ title, desc, children, locked }) => (
    <div
      style={{
        border: "1px solid #1f2937",
        borderRadius: 12,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        opacity: locked ? 0.5 : 1,
      }}
    >
      <div style={{ fontWeight: 700 }}>{title}</div>
      <div className="small">{desc}</div>
      <div style={{ marginTop: "auto" }}>{children}</div>
    </div>
  );

  const coreReady =
    painterUnlocked &&
    testerUnlocked &&
    !brokenAsm &&
    !brokenPnt &&
    !brokenTst;

  return (
    <div className="panel">
      <h3 style={{ margin: "4px 0 10px" }}>
        Loja
      </h3>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 12,
        }}
      >
        <Card
          title="Velocidade"
          desc="Esteira gira mais rápido."
        >
          <button className="btn" onClick={buySpeed}>
            Comprar (−{costSpeed})
          </button>
        </Card>

        <Card
          title="Esteira Automática"
          desc="Permite programar spawn(ms)."
        >
          <button
            className="btn"
            onClick={buyAutoBelt}
            disabled={autoUnlocked}
          >
            {autoUnlocked
              ? "Já adquirido"
              : "Comprar (−5)"}
          </button>
        </Card>

        <Card
          title="Desbloquear VISION"
          desc={
            coreReady
              ? "Inspeção óptica. (−25)"
              : "Conserte ASSEMBLER/PAINTER/TESTER primeiro."
          }
          locked={!coreReady}
        >
          <button
            className="btn"
            onClick={buyVision}
            disabled={visionUnlocked || !coreReady}
          >
            {visionUnlocked
              ? "Já desbloqueada"
              : "Desbloquear (−25)"}
          </button>
        </Card>

        <Card
          title="Desbloquear PACKER"
          desc={
            !visionUnlocked
              ? "Requer VISION."
              : "Permite pack(ms). (−20)"
          }
          locked={!visionUnlocked}
        >
          <button
            className="btn"
            onClick={buyPacker}
            disabled={!visionUnlocked || packerUnlocked}
          >
            {packerUnlocked
              ? "Já desbloqueado"
              : "Desbloquear (−20)"}
          </button>
        </Card>

        <Card
          title={`Sensores+ (Nível ${sensorLvl})`}
          desc={`Bônus atual por sensor: +${fmt(
            sensorBonus
          )}`}
        >
          <button className="btn" onClick={buySensor}>
            Aprimorar (−{costSensor})
          </button>
        </Card>

        <Card
          title={`Otimizador (Nível ${optLvl})`}
          desc={`Fator de tempo atual: x${durFactor.toFixed(
            2
          )}`}
        >
          <button className="btn" onClick={buyOpt}>
            Aprimorar (−{costOpt})
          </button>
        </Card>

        <Card
          title="Estabilizador (60s)"
          desc="Desativa todos os defeitos por 60s. (recarga 120s)"
        >
          <button
            className="btn"
            onClick={activateStabilizer}
            disabled={stbActive || stbCdLeft > 0}
          >
            {stbActive
              ? "Ativo..."
              : stbCdLeft > 0
              ? `Em recarga ${Math.ceil(
                  stbCdLeft / 1000
                )}s`
              : `Ativar (−${costStb})`}
          </button>
        </Card>

        <Card
          title={`Armazenagem (Nível ${storageLvl})`}
          desc={`Capacidade: ${cap} itens.`}
        >
          <button className="btn" onClick={buyStorage}>
            Aprimorar (−{costStorage})
          </button>
        </Card>

        <Card
          title={`Robô de Manutenção (Nível ${maintLvl})`}
          desc="Menos chance de defeitos."
        >
          <button className="btn" onClick={buyMaint}>
            Aprimorar (−{costMaint})
          </button>
        </Card>

        <Card
          title="Buffer de Itens"
          desc={`Solta até ${BUFFER_BURST_COUNT} peças. Recarga 25s.`}
        >
          <button
            className="btn"
            onClick={bufferReady ? onBuffer : undefined}
            disabled={!bufferReady}
          >
            {bufferReady
              ? "Ativar Buffer"
              : `Em recarga ${Math.ceil(
                  bufferCdLeft / 1000
                )}s`}
          </button>
        </Card>
      </div>
    </div>
  );
}

function ResearchPanel({ coins, research, catalog, onBuy }) {
  return (
    <div className="panel">
      <h3 style={{ margin: "4px 0 10px" }}>
        Pesquisa (Tech Tree)
      </h3>
      <div
        className="small"
        style={{ marginBottom: 8 }}
      >
        Saldo: {fmt(coins)} moedas
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, 1fr)",
          gap: 12,
        }}
      >
        {catalog.map((node) => (
          <div
            key={node.key}
            style={{
              border: "1px solid #1f2937",
              borderRadius: 12,
              padding: 12,
              display: "flex",
              gap: 8,
              alignItems: "center",
            }}
          >
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>
                {node.label}
              </div>
              <div className="small">
                Custo: {node.cost}
              </div>
            </div>
            <button
              className="btn"
              disabled={research[node.key]}
              onClick={() => onBuy(node.key, node.cost)}
            >
              {research[node.key]
                ? "Concluída"
                : "Pesquisar"}
            </button>
          </div>
        ))}
      </div>
      <div
        className="small"
        style={{ opacity: 0.85, marginTop: 8 }}
      >
        Dica: “Fundamentos de Lógica / Seleção / Laços”
        liberam if / else / while para códigos mais
        complexos.
      </div>
    </div>
  );
}

function ChallengesPanel({
  ch1Done,
  ch2Done,
  ch3Done,
  packedCount,
  peakCoins,
  noDefMs,
}) {
  const Row = ({ done, title, desc, extra }) => (
    <div className={`check ${done ? "done" : ""}`}>
      <div>{done ? "Concluído" : ""}</div>
      <div>
        <div style={{ fontWeight: 700 }}>
          {title}
        </div>
        <div className="small">{desc}</div>
        {extra && (
          <div
            className="small"
            style={{ opacity: 0.8 }}
          >
            {extra}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <div className="panel">
      <h3 style={{ margin: "4px 0 10px" }}>
        Desafios
      </h3>
      <div style={{ display: "grid", gap: 8 }}>
        <Row
          done={ch1Done}
          title="Primeiras 15 caixas"
          desc="+10 moedas"
          extra={`Progresso: ${packedCount}/15`}
        />
        <Row
          done={ch2Done}
          title="Fluxo sem defeitos (45s)"
          desc="+12 moedas"
          extra={
            ch2Done
              ? "Concluído!"
              : `Tempo atual sem defeitos: ${(
                  noDefMs / 1000
                ).toFixed(1)}s`
          }
        />
        <Row
          done={ch3Done}
          title="Pico de riqueza (120 moedas)"
          desc="+15 moedas"
          extra={`Pico atual: ${fmt(peakCoins)}`}
        />
      </div>
    </div>
  );
}

function GuidePanel({ unlocks, research }) {
  return (
    <div className="panel guide">
      <h3 style={{ margin: "4px 0 10px" }}>
        Guia de Programação (Básico)
      </h3>
      <pre className="dsl" style={{ minHeight: 0 }}>
spawn(3500)      # solta 1 peça a cada 3,5s
process_raw(450) # ASSEMBLER
paint(450)       # PAINTER (receitas mudam a janela ideal)
test(450)        # TESTER
inspect(450)     # VISION
pack(450)        # PACKER
      </pre>
      <ul>
        <li>
          Uma linha por máquina, número em{" "}
          <b>ms</b> dentro dos parênteses.
        </li>
        <li>
          Receitas de pintura alteram a janela segura
          e o bônus final.
        </li>
        <li>
          Qualidade (VISION) gera bônus extra:
          Q1–Q4.
        </li>
      </ul>
      <h4>Desbloqueios de linguagem</h4>
      <ul>
        <li>
          <b>if</b>:{" "}
          {unlocks.if || research.logic
            ? "liberado"
            : "pesquise 'Fundamentos de Lógica' ou entregue 10 caixas"}
        </li>
        <li>
          <b>else</b>:{" "}
          {unlocks.else || research.selection
            ? "liberado"
            : "pesquise 'Estruturas de Seleção' ou entregue 30 caixas"}
        </li>
        <li>
          <b>while</b>:{" "}
          {unlocks.while || research.loops
            ? "liberado"
            : "pesquise 'Laços Controlados' ou atinja 80 moedas de pico"}
        </li>
      </ul>
      <p className="small">
        Bônus por transformação: +0,3 por fase
        concluída; Bônus de receita e Q são
        adicionais.
      </p>
    </div>
  );
}

function GoalsPanel({
  unlocks,
  packedCount,
  peakCoins,
  autoUnlocked,
  autoConfigured,
  brokenAsm,
  brokenPnt,
  brokenTst,
  painterUnlocked,
  testerUnlocked,
  visionUnlocked,
  packerUnlocked,
  sensorLvl,
  optLvl,
  storageLvl,
  maintLvl,
  research,
}) {
  const Row = ({ done, title, desc }) => (
    <div className={`check ${done ? "done" : ""}`}>
      <div>{done ? "✔" : "—"}</div>
      <div>
        <div style={{ fontWeight: 700 }}>
          {title}
        </div>
        <div className="small">{desc}</div>
      </div>
    </div>
  );
  return (
    <div className="panel">
      <h3 style={{ margin: "4px 0 10px" }}>
        Objetivos & Desbloqueios
      </h3>
      <div style={{ display: "grid", gap: 8 }}>
        <Row
          done={!brokenAsm}
          title="Consertar ASSEMBLER"
          desc="process_raw(300–600) e Consertar (−10)"
        />
        <Row
          done={!brokenPnt}
          title="Consertar PAINTER"
          desc="paint(300–600) e Consertar (−10)"
        />
        <Row
          done={!brokenTst}
          title="Consertar TESTER"
          desc="test(300–600) e Consertar (−10)"
        />
        <Row
          done={autoUnlocked}
          title="Comprar Esteira Automática"
          desc="Compre na loja (−5) e programe spawn(ms)"
        />
        <Row
          done={autoConfigured}
          title="Ativar Esteira Automática"
          desc="Programar → CONVEYOR: spawn(tempo) + Ativar AUTO"
        />
        <Row
          done={visionUnlocked}
          title="Desbloquear VISION"
          desc="Compre na loja (−25)"
        />
        <Row
          done={packerUnlocked}
          title="Desbloquear PACKER"
          desc="Compre na loja (−20)"
        />
        <Row
          done={sensorLvl > 0}
          title="Aprimorar Sensores+"
          desc={`Nível atual: ${sensorLvl}`}
        />
        <Row
          done={optLvl > 0}
          title="Aprimorar Otimizador"
          desc={`Fator: x${Math.max(
            0.4,
            1 - 0.06 * optLvl
          ).toFixed(2)}`}
        />
        <Row
          done={storageLvl > 0}
          title="Aprimorar Armazenagem"
          desc={`Cap: ${12 + 4 * storageLvl}`}
        />
        <Row
          done={maintLvl > 0}
          title="Robô de Manutenção"
          desc="Menos chance de defeitos"
        />
        <Row
          done={unlocks.if || research.logic}
          title="Desbloquear if"
          desc="Pesquisa ou progresso"
        />
        <Row
          done={unlocks.else || research.selection}
          title="Desbloquear else"
          desc="Pesquisa ou progresso"
        />
        <Row
          done={unlocks.while || research.loops}
          title="Desbloquear while"
          desc="Pesquisa ou progresso"
        />
        <Row
          done={research.paintPremium}
          title="Tintas Premium"
          desc="Receitas Vermelho/Metálico"
        />
        <Row
          done={research.visionQ}
          title="Inspeção Avançada"
          desc="Mostrar Q na peça"
        />
        <Row
          done={research.autoAdjust}
          title="Auto-Ajuste"
          desc="Tolerância a defeitos"
        />
        <Row
          done={research.analytics}
          title="Análise de Linha"
          desc="Estatísticas detalhadas"
        />
        <Row
          done={packedCount >= 1}
          title="Produção iniciada"
          desc={`Caixas entregues: ${packedCount}`}
        />
        <Row
          done={peakCoins >= 1}
          title="Moedas acumuladas"
          desc={`Pico atual: ${fmt(peakCoins)}`}
        />
      </div>
    </div>
  );
}

/* ===== Tutorial Overlay ===== */
function TutorialOverlay({ onClose }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.85)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
      }}
    >
      <div
        style={{
          width: "min(480px, 90%)",
          background: "#020617",
          border: "1px solid #1f2937",
          borderRadius: 16,
          padding: 16,
          boxShadow: "0 20px 40px rgba(0,0,0,0.6)",
        }}
      >
        <h3 style={{ margin: "0 0 8px" }}>
          Primeiros passos na fábrica
        </h3>
        <p
          style={{
            fontSize: 14,
            opacity: 0.85,
            marginBottom: 8,
          }}
        >
          Ideia: você vai consertar as três primeiras máquinas
          e ajustar tempos (em milissegundos) para a linha
          começar a funcionar sozinha.
        </p>
        <ol
          style={{
            fontSize: 14,
            paddingLeft: 18,
            marginBottom: 10,
          }}
        >
          <li>
            Na aba <b>Linha</b>, use o botão{" "}
            <b>DEBUG (Manual)</b> para soltar peças e juntar
            algumas moedas.
          </li>
          <li>
            Vá para a aba <b>Programar</b> e, em{" "}
            <b>ASSEMBLER</b>, escreva uma linha como{" "}
            <code>process_raw(450)</code> e clique em{" "}
            <b>Consertar</b>.
          </li>
          <li>
            Faça o mesmo para <b>PAINTER</b>{" "}
            (<code>paint(450)</code>) e <b>TESTER</b>{" "}
            (<code>test(450)</code>). Assim as três primeiras
            máquinas saem do estado quebrado.
          </li>
          <li>
            Junte moedas, vá na aba <b>Loja</b> e compre a{" "}
            <b>Esteira Automática</b>. Depois, em{" "}
            <b>Programar → CONVEYOR</b>, escreva, por exemplo,{" "}
            <code>spawn(3500)</code> e ative a esteira
            automática.
          </li>
          <li>
            Conforme avança, você libera <b>VISION</b>,{" "}
            <b>PACKER</b>, pesquisas de lógica e pode usar{" "}
            <b>if / else / while</b> para criar regras mais
            inteligentes.
          </li>
        </ol>
        <p
          style={{
            fontSize: 13,
            opacity: 0.8,
            marginBottom: 10,
          }}
        >
          Dica: se algo travar, confira os avisos de defeito
          sobre as máquinas e ajuste o tempo em ms de acordo
          com a descrição.
        </p>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
          }}
        >
          <button className="btn primary" onClick={onClose}>
            Entendi, vamos jogar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===== CSS SUGERIDO (adicione no seu index.css):
.item { position:absolute; top:22px; width:34px; height:34px; display:flex; align-items:center; justify-content:center; border:2px solid #374151; border-radius:8px; background:#111827; }
.item.paint { border-color:#3b82f6; }
.item.insp  { border-color:#a78bfa; }
.qBadge { position:absolute; top:-12px; right:-10px; font-size:12px; padding:2px 6px; border-radius:8px; background:#111827; border:1px solid #374151; }
.qBadge.Q4 { border-color:#10b981; }
.qBadge.Q3 { border-color:#3b82f6; }
.qBadge.Q2 { border-color:#f59e0b; }
.qBadge.Q1 { border-color:#ef4444; }
*/

