    /****************************************************************************************
     * RiverWatch Script v1.0-beta-cab007
     * - Loads authorized data through the authenticated API before rendering
     * - No embedded portfolio data; failed initial synchronization blocks dashboard entry
     * - Adds River Health Engine v1.1, Boat Health Engine v1.1, Voyage Health Engine v1.1
     ****************************************************************************************/

    let riverwatchDashboardInitialized = false;
    let riverwatchBootReady = false;

    function setBootState(state, text) {
        const monitor = document.getElementById("bootMonitor");
        const retry = document.getElementById("bootRetryBtn");
        const failure = document.getElementById("bootFailureText");
        const enter = document.getElementById("enterBridgeBtn");
        const steps = {
            init: document.getElementById("bootStepInit"),
            core: document.getElementById("bootStepCore"),
            logbook: document.getElementById("bootStepLogbook"),
            ready: document.getElementById("bootStepReady")
        };
        const order = ["init", "core", "logbook", "ready"];
        let activeKey = "init";
        if (text === "SYNCING CORE DATA" || text === "CORE SYNC FAILED") activeKey = "core";
        else if (text === "SYNCING LOGBOOK" || text === "LOGBOOK SYNC FAILED") activeKey = "logbook";
        else if (text === "BRIDGE READY") activeKey = "ready";

        const activeIndex = order.indexOf(activeKey);
        order.forEach((key, i) => {
            const el = steps[key];
            if (!el) return;
            el.classList.remove("pending", "active", "done", "failed");
            if (state === "failed" && key === activeKey) el.classList.add("failed");
            else if (i < activeIndex || (state === "ready" && i <= activeIndex)) el.classList.add("done");
            else if (i === activeIndex) el.classList.add("active");
            else el.classList.add("pending");
            const mark = el.querySelector(".boot-mark");
            if (mark) mark.textContent = el.classList.contains("done") ? "✓" : (el.classList.contains("failed") ? "✕" : "●");
        });

        if (monitor) monitor.dataset.state = state;
        if (failure) failure.classList.toggle("hidden", state !== "failed");
        if (retry) {
            const failed = state === "failed";
            retry.disabled = !failed;
            retry.setAttribute("aria-disabled", String(!failed));
        }
        if (enter) enter.disabled = state !== "ready";
        const intro = document.getElementById("intro");
        if (intro) intro.classList.toggle("bridge-ready", state === "ready");
    }

    async function bootRiverWatch() {
        riverwatchBootReady = false;
        setBootState("syncing", "SYNCING CORE DATA");
        const coreOk = await initializeCoreData(false);
        if (!coreOk) {
            setBootState("failed", "CORE SYNC FAILED");
            return;
        }

        setBootState("syncing", "SYNCING LOGBOOK");
        const logbookOk = await initializeLogbookData();
        if (!logbookOk) {
            setBootState("failed", "LOGBOOK SYNC FAILED");
            return;
        }

        await openPowerHistory();
        runCalculationEngines();
        riverwatchDashboardInitialized = true;
        riverwatchBootReady = true;
        setBootState("ready", "BRIDGE READY");
    }

    function retryBoot() {
        window.location.reload();
    }

    async function showDashboard() {
        if (!riverwatchBootReady) return;
        document.getElementById("intro").classList.add("hidden");
        if(typeof rwIntroAnimation !== "undefined")rwIntroAnimation?.sync();
        document.getElementById("dashboard").classList.remove("hidden");
        setHealthMatrixOpen(false, false);
        runCalculationEngines();
        renderDashboard();
        showAppPage("dashboardPage");
    }

    async function refreshDashboard() {
        const button = document.getElementById("refreshDashboardBtn");
        if (button) { button.disabled = true; button.classList.add("refreshing"); }
        const ok = await initializeCoreData(true);
        if (document.querySelector(".nav-tab.active")?.dataset?.page === "boatyardPage") await initializeLogbookData();
        if (ok) {
            runCalculationEngines();
            renderDashboard();
        }
        showAppPage(document.querySelector(".nav-tab.active")?.dataset?.page || "dashboardPage");
        if (button) { button.disabled = false; button.classList.remove("refreshing"); }
    }

    function showIntro() {
        document.getElementById("dashboard").classList.add("hidden");
        const intro = document.getElementById("intro");
        intro.classList.remove("hidden", "intro-animate");
        void intro.offsetWidth;
        intro.classList.add("intro-animate");
        window.scrollTo(0,0);
        if(typeof rwIntroAnimation !== "undefined")rwIntroAnimation?.size();
    }

    async function navigateAppPage(pageId) {
        if (pageId === "dashboardPage" || pageId === "boatyardPage") {
            const ok = await initializeCoreData(true);
            if (pageId === "boatyardPage") await initializeLogbookData();
            if (ok) { runCalculationEngines(); renderDashboard(); }
        } else if (pageId === "logbookPage") {
            await initializeLogbookData();
        }
        showAppPage(pageId);
    }

    function showAppPage(pageId) {
        const previousPage = document.querySelector(".nav-tab.active")?.dataset.page;
        document.querySelectorAll(".app-page").forEach(page => page.classList.toggle("hidden", page.id !== pageId));
        document.querySelectorAll(".nav-tab").forEach(tab => {
            const active = tab.dataset.page === pageId;
            tab.classList.toggle("active", active);
            if (active) tab.setAttribute("aria-current", "page");
            else tab.removeAttribute("aria-current");
        });
        if (pageId === "dashboardPage") {
            if (previousPage !== pageId) setHealthMatrixOpen(false, false);
            renderDigitalCluster();
        }
        if (pageId === "boatyardPage") renderBoatyard();
        if (pageId === "logbookPage") renderOpenSeaLogbook();
        if (typeof renderRiverWatchHud === "function") renderRiverWatchHud();
    }

    async function initializeCoreData(preserveLkg = true) {
        if (!window.RWSecure || document.body.dataset.rwLocked === "true") return false;
        const hub = riverwatch?.policy?.marketDataHub;
        if (!hub || hub.enabled !== true || typeof RiverWatchMarketEngine === "undefined" ||
            typeof RiverWatchMarketEngine.loadCoreData !== "function") return false;

        const snapshot = preserveLkg ? JSON.parse(JSON.stringify(riverwatch)) : null;
        try {
            const ok = await RiverWatchMarketEngine.loadCoreData();
            if (!ok && snapshot) {
                Object.keys(riverwatch).forEach(key => delete riverwatch[key]);
                Object.assign(riverwatch, snapshot);
            }
            return ok === true;
        } catch (error) {
            if (snapshot) {
                Object.keys(riverwatch).forEach(key => delete riverwatch[key]);
                Object.assign(riverwatch, snapshot);
            }
            console.warn("RiverWatch Core Data sync failed. LKG retained.", error);
            return false;
        }
    }

    async function initializeLogbookData() {
        if (!window.RWSecure || document.body.dataset.rwLocked === "true") return false;
        try {
            if (typeof RiverWatchMarketEngine === "undefined" || typeof RiverWatchMarketEngine.loadOpenSeaLogbook !== "function") return false;
            const loaders = [RiverWatchMarketEngine.loadOpenSeaLogbook()];
            if (typeof RiverWatchMarketEngine.loadMarketPeak === "function") loaders.push(RiverWatchMarketEngine.loadMarketPeak());
            const results = await Promise.allSettled(loaders);
            return results[0].status === "fulfilled" && results[0].value === true;
        } catch (error) {
            console.warn("RiverWatch Logbook sync failed.", error);
            return false;
        }
    }


    function runCalculationEngines() {
        calculateRiverHealth();
        calculatePortfolioPosition();
        // Recompute from the same fleet-wide Hub snapshot used by Voyage Health.
        riverwatch.calc.requiredCAGR = calculateRequiredCAGR();
        calculateBoatHealth();
        // Keep the KST date, historical snapshots and live ratio on the same calculation cycle.
        riverwatch.calc.engineDailyTrace = getEngineDailyTrace(undefined, new Date(), riverwatch.calc.enginePower);
        calculateVoyageHealth();
        calculateVoyagePhase();
        riverwatch.calc.daysSinceAction = calculateDaysSinceAction();
        updateDecisionEngine();
        riverwatch.calc.captainNote = buildCaptainNote();
        riverwatch.calc.logbook = buildLatestSnapshot();
    }

    // River Health only. Leave the portfolio conversion rate and all original feeds intact.
    function riverInputs(raw, auto, now = Date.now()) {
        const config = { ...raw };
        const market = { usdkrw: auto.usdkrw, fxAsOf: auto.fxAsOf, vix: auto.vix };
        const dates = {};
        const maps = {
            OW37D: { HIKING: "hiking", CUTTING: "cutting", PAUSE: "pause" },
            OW38D: { INCREASING: "increasing", DECREASING: "decreasing", STABLE: "stable" },
            OW25A: { STR_INC: "strongIncreasing", INC: "increasing", STABLE: "stable", DEC: "decreasing", STR_DEC: "strongDecreasing" }
        };
        for (const id of ["OW18", "OW22A", "OW37D", "OW38D", "OW13", "OW25A", "OW28"]) {
            const fields = String(config["river" + id] || "").split("|");
            if (fields.length !== 3) continue;
            const [v, date, stamp] = fields;
            if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(stamp)) continue;
            const age = now - Date.parse(stamp.replace(" ", "T") + "+09:00");
            if (!Number.isFinite(age) || age < 0 || age > 90 * 60000) continue;
            const iso = id === "OW38D" ? date + "-01" : date;
            if (!/^\d{4}-\d\d-\d\d$/.test(iso) || !Number.isFinite(Date.parse(iso)) ||
                new Date(iso).toISOString().slice(0, 10) !== iso || iso > stamp.slice(0, 10)) continue;
            if (maps[id]) {
                if (!Object.prototype.hasOwnProperty.call(maps[id], v)) continue;
                const prop = { OW37D: "fedRateState", OW38D: "m2Trend", OW25A: "aiCapexTrend" }[id];
                config[prop] = maps[id][v];
                if (id === "OW25A") config.aiCapexUpdated = date;
            } else {
                const n = Number(v);
                if (!v.trim() || !Number.isFinite(n) || (id === "OW28" ? n < -100 : n <= 0)) continue;
                if (id === "OW18") Object.assign(market, { usdkrw: n, fxAsOf: date });
                if (id === "OW13") market.vix = n;
                if (id === "OW22A") Object.assign(config, { BrentPrice: n, BrentPriceAsOf: date });
                if (id === "OW28") Object.assign(config, { nvdaDcRevenueGrowth: n, nvdaDcRevenueUpdated: date });
            }
            dates[id] = date;
        }
        return { config, market, dates };
    }

    function calculateRiverHealth() {
        const policy = riverwatch.policy || {};
        const weights = policy.riverMetricWeights || {};
        const scoring = policy.riverHealthScoring || {};
        const { config, market } = riverInputs(riverwatch.manualConfig, riverwatch.auto);
        const calibration = riverwatch.riverCalibration || {};

        const brentPrice = toFiniteNumber(config.BrentPrice ?? config.brentPrice ?? riverwatch.auto.BrentPrice);
        const fedRate = toFiniteNumber(config.fedRate);
        const nvdaGrowth = toFiniteNumber(config.nvdaDcRevenueGrowth);

        const fedLevelScore = scoreCalibrationUpper(calibration.FED_RATE_LEVEL, fedRate);
        const fedDirectionScore = scoreCalibrationState(calibration.FED_DIRECTION, fedCalibrationState(config.fedRateState));
        const fedScore = Number.isFinite(fedLevelScore) && Number.isFinite(fedDirectionScore)
            ? (fedLevelScore * 0.60) + (fedDirectionScore * 0.40)
            : null;

        const aiFresh = isManualSensorFresh(config.aiCapexUpdated, policy.manualSensorStaleDays ?? 120);
        const nvdaFresh = isManualSensorFresh(config.nvdaDcRevenueUpdated, policy.manualSensorStaleDays ?? 120);

        const metricScores = {
            fedRate: fedScore,
            vix: scoreCalibrationUpper(calibration.VIX_LEVEL, toFiniteNumber(market.vix)),
            oil: scoreCalibrationUpper(calibration.BRENT_LEVEL, brentPrice),
            usdkrw: scoreCalibrationUpper(calibration.USD_KRW, toFiniteNumber(market.usdkrw)),
            aiCapex: aiFresh ? scoreFromState(scoring.aiCapexTrend, config.aiCapexTrend) : null,
            nvdaDcRevenue: nvdaFresh ? scoreCalibrationLower(calibration.NVDA_DC_REVENUE_GROWTH, nvdaGrowth) : null,
            m2: scoreFromState(scoring.m2Trend, config.m2Trend)
        };

        const validWeight = validScoreWeight(metricScores, weights);
        const minimumValidWeight = Number(policy.riverHealthMinimumValidWeight ?? 70);
        const riverHealthRaw = validWeight >= minimumValidWeight ? weightedAverage(metricScores, weights) : null;

        riverwatch.calc.riverMetricScores = metricScores;
        riverwatch.calc.riverMetricFreshness = { aiCapex: aiFresh, nvdaDcRevenue: nvdaFresh };
        riverwatch.calc.riverHealthValidWeight = validWeight;
        riverwatch.calc.fedRateLevelScore = fedLevelScore;
        riverwatch.calc.fedRateDirectionScore = fedDirectionScore;
        riverwatch.calc.brentPrice = brentPrice;
        riverwatch.calc.riverHealth = Number.isFinite(riverHealthRaw) ? Math.round(riverHealthRaw) : null;

        // Legacy interpretation-only outputs remain separate from River Health scoring.
        const favorability = calculateRiverFavorability(brentPrice);
        riverwatch.calc.growthFavorability = favorability.growth;
        riverwatch.calc.defensiveFavorability = favorability.defensive;

        riverwatch.calc.actionReason = buildActionReason();
    }


    function getEnabledPortfolioConfig() {
        const configRows = Array.isArray(riverwatch.portfolioConfiguration)
            ? riverwatch.portfolioConfiguration
            : [];

        return configRows
            .filter(item => item && item.isEnabled !== false)
            .map(item => ({
                configOrder: Number(item.configOrder ?? 999),
                configId: String(item.configId || "").trim().toUpperCase(),
                displayLabel: String(item.displayLabel || item.configId || "").trim(),
                targetWeight: Number(item.targetWeight ?? 0),
                controlType: String(item.controlType || "MIN").trim().toUpperCase(),
                assetRole: String(item.assetRole || "GROWTH").trim().toUpperCase(),
                assetClass: String(item.assetClass || item.configId || "").trim().toUpperCase()
            }))
            .filter(item => item.configId)
            .sort((a, b) => a.configOrder - b.configOrder);
    }

    function calculatePortfolioPosition() {
        const portfolio = Array.isArray(riverwatch.portfolio) ? riverwatch.portfolio : [];
        const portfolioConfig = getEnabledPortfolioConfig();
        const configById = portfolioConfig.reduce((acc, item) => {
            acc[item.configId] = item;
            return acc;
        }, {});

        const config = riverwatch.manualConfig || {};
        const usdkrw = Number(riverwatch.auto.usdkrw ?? 0);

        const assetGroups = {};
        let currentPosition = Number(config.cashKRW ?? 0);
        let costBasis = Number(config.cashKRW ?? 0);

        portfolio.forEach(item => {
            const holdingTicker = String(item.holdingTicker || item.ticker || "").trim().toUpperCase();
            const holdingGroup = String(item.holdingGroup || item.groupId || item.ticker || "").trim().toUpperCase();
            const quantity = Number(item.quantity ?? item.shares ?? 0);
            const avgPriceKRW = Number(item.avgPriceKRW ?? item.avgCostKRW ?? 0);
            const currentPriceUSD = getMarketPriceUSD(holdingTicker);

            if (!holdingTicker || !holdingGroup) return;

            const currentValueKRW = quantity * currentPriceUSD * usdkrw;
            const costBasisKRW = quantity * avgPriceKRW;

            currentPosition += currentValueKRW;
            costBasis += costBasisKRW;

            const cfg = configById[holdingGroup] || {
                configId: holdingGroup,
                displayLabel: holdingGroup,
                targetWeight: 0,
                controlType: "MIN",
                assetRole: "GROWTH",
                assetClass: holdingGroup
            };

            if (!assetGroups[holdingGroup]) {
                assetGroups[holdingGroup] = {
                    ticker: holdingGroup,              // backward-compatible group key
                    configId: holdingGroup,
                    label: cfg.displayLabel || holdingGroup,
                    displayLabel: cfg.displayLabel || holdingGroup,
                    valueKRW: 0,
                    costBasisKRW: 0,
                    quantity: 0,
                    target: Number(cfg.targetWeight ?? 0),
                    controlType: String(cfg.controlType || "MIN").toUpperCase(),
                    assetRole: String(cfg.assetRole || "GROWTH").toUpperCase(),
                    assetClass: String(cfg.assetClass || cfg.configId || holdingGroup).toUpperCase()
                };
            }

            assetGroups[holdingGroup].valueKRW += currentValueKRW;
            assetGroups[holdingGroup].costBasisKRW += costBasisKRW;
            assetGroups[holdingGroup].quantity += quantity;
            // Keep ticker detail on the same price and exchange-rate basis as the group.
            const members = (assetGroups[holdingGroup].members ??= Object.create(null));
            const member = (members[holdingTicker] ??= { name: holdingTicker, v: 0, b: 0, quantity: 0 });
            member.v += currentValueKRW;
            member.b += costBasisKRW;
            member.quantity += quantity;
        });

        const allocationHoldings = portfolioConfig.map(cfg => {
            const group = assetGroups[cfg.configId] || {
                ticker: cfg.configId,
                configId: cfg.configId,
                label: cfg.displayLabel,
                displayLabel: cfg.displayLabel,
                valueKRW: 0,
                costBasisKRW: 0,
                quantity: 0,
                target: Number(cfg.targetWeight ?? 0),
                controlType: String(cfg.controlType || "MIN").toUpperCase(),
                assetRole: String(cfg.assetRole || "GROWTH").toUpperCase(),
                assetClass: String(cfg.assetClass || cfg.configId || "").toUpperCase()
            };

            const current = currentPosition > 0 ? (group.valueKRW / currentPosition) * 100 : 0;
            return {
                ...group,
                current,
                target: Number(cfg.targetWeight ?? group.target ?? 0),
                controlType: String(cfg.controlType || group.controlType || "MIN").toUpperCase(),
                assetRole: String(cfg.assetRole || group.assetRole || "GROWTH").toUpperCase(),
                assetClass: String(cfg.assetClass || group.assetClass || cfg.configId || "").toUpperCase(),
                displayLabel: cfg.displayLabel || group.displayLabel || cfg.configId
            };
        });

        riverwatch.calc.currentPosition = currentPosition;
        riverwatch.calc.costBasis = costBasis;
        riverwatch.calc.boatPnL = currentPosition - costBasis;
        riverwatch.calc.boatReturn = costBasis > 0 ? ((currentPosition / costBasis) - 1) * 100 : 0;
        riverwatch.calc.allocationHoldings = allocationHoldings;
    }

    function getMarketPriceUSD(ticker) {
        const key = String(ticker || "").toUpperCase();
        const marketPrices = riverwatch.auto.marketPrices || {};

        if (typeof marketPrices[key] === "number" && !Number.isNaN(marketPrices[key])) return marketPrices[key];
        if (typeof riverwatch.auto[key] === "number" && !Number.isNaN(riverwatch.auto[key])) return riverwatch.auto[key];
        return 0;
    }

    function calculateBoatHealth() {
        const holdings = riverwatch.calc.allocationHoldings || [];

        const trimBalance = calculateAllocationAlignment(holdings);
        const exposure = calculateBoatExposure(holdings);
        const riverFit = calculateRiverSuitability();
        const expectedCAGR = toFiniteNumber((riverwatch.manualConfig || {}).expectedCAGR);
        const requiredCAGR = riverwatch.calc.requiredCAGR;
        const enginePowerRatio = Number.isFinite(expectedCAGR) && expectedCAGR >= 0
            && Number.isFinite(requiredCAGR) && requiredCAGR > 0
            ? (expectedCAGR / requiredCAGR) * 100
            : null;
        // No positive growth is required if the scheduled contributions alone meet the target.
        const enginePowerScore = requiredCAGR === 0 && Number.isFinite(expectedCAGR) && expectedCAGR >= 0
            ? 100 : scoreEnginePower(enginePowerRatio);
        riverwatch.calc.enginePower = enginePowerRatio;
        const fuelSupply = calculateFuelSupply();

        // New Boat Health SSOT names. Legacy aliases are retained only so older UI/helpers do not break.
        riverwatch.calc.trimBalance = trimBalance;
        riverwatch.calc.riverFit = riverFit;
        riverwatch.calc.enginePowerScore = enginePowerScore;
        riverwatch.calc.fuelSupply = fuelSupply;
        riverwatch.calc.allocationAlignment = trimBalance;
        riverwatch.calc.riverSuitability = riverFit;
        riverwatch.calc.growthExposure = exposure.growth;
        riverwatch.calc.defensiveExposure = exposure.defensive;
        riverwatch.calc.boatArchetype = getBoatArchetype(exposure.growth);

        riverwatch.calc.boatHealth = Math.round(weightedAverage({
            trimBalance,
            riverFit,
            enginePower: enginePowerScore,
            fuelSupply
        }, riverwatch.policy.boatHealthWeights || {}));
    }

    function calculateAllocationAlignment(holdings) {
        if (!holdings.length) return 0;

        const scores = holdings.map(item => {
            const limit = Number(item.target ?? 0);
            const currentValue = Number(item.current ?? 0);
            const controlType = String(item.controlType || "MIN").toUpperCase();
            if (limit <= 0) return 100;

            if (controlType === "MAX") {
                return currentValue <= limit ? 100 : Math.round(Math.max(0, Math.min(100, (limit / currentValue) * 100)));
            }

            if (controlType === "TARGET" || controlType === "BAND") {
                const correctedGap = Math.abs(Math.trunc(currentValue - limit));
                return Math.round(Math.max(0, Math.min(100, 100 - correctedGap * 10)));
            }

            // Default MIN: core groups should be maintained at or above target weight.
            return currentValue >= limit ? 100 : Math.round(Math.max(0, Math.min(100, (currentValue / limit) * 100)));
        });

        return Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
    }

    function calculateBoatExposure(holdings) {
        let growth = 0;
        let defensive = 0;

        holdings.forEach(item => {
            const value = Number(item.current ?? 0);
            const role = String(item.assetRole || "").toUpperCase();
            if (role === "GROWTH") growth += value;
            if (role === "DEFENSIVE") defensive += value;
        });

        return {
            growth: Math.round(growth * 10) / 10,
            defensive: Math.round(defensive * 10) / 10
        };
    }

    function calculateRiverSuitability() {
        const river = toFiniteNumber(riverwatch.calc.riverHealth);
        if (!Number.isFinite(river)) return null;

        // Koru design-range fit, not tactical market-timing fit.
        // TAILWIND / CALM / HEADWIND are within the normal design range.
        if (river >= 70) return 100;
        if (river >= 55) return 90;   // ROUGH: reduced design margin.
        return 60;                    // STORM: outside normal design range.
    }

    function calculateStructuralIntegrity(holdings) {
        const maxHolding = Math.max(...holdings.map(item => Number(item.current ?? 0)), 0);

        // CAB-021b: structural scoring now follows PortfolioConfig.assetClass,
        // not ticker-specific assumptions such as IAUM/BITQ.
        const reserveExposure = sumCurrentByAssetClass(holdings, ["GOLD", "RESERVE"]);
        const speculationExposure = sumCurrentByAssetClass(holdings, ["CRYPTO", "SPECULATIVE"]);

        const diversification = scoreDiversification(maxHolding);
        const reserve = scoreReserve(reserveExposure);
        const speculation = scoreSpeculation(speculationExposure);

        riverwatch.calc.diversificationScore = diversification;
        riverwatch.calc.reserveScore = reserve;
        riverwatch.calc.speculationScore = speculation;
        riverwatch.calc.reserveExposure = Math.round(reserveExposure * 10) / 10;
        riverwatch.calc.speculationExposure = Math.round(speculationExposure * 10) / 10;

        return Math.round(weightedAverage({
            diversification,
            reserve,
            speculation
        }, riverwatch.policy.structuralIntegrityWeights || {}));
    }

    function sumCurrentByAssetClass(holdings, classNames) {
        const allowed = new Set(classNames.map(name => String(name).toUpperCase()));

        return holdings.reduce((sum, item) => {
            const assetClass = String(item.assetClass || item.configId || item.ticker || "").toUpperCase();
            return allowed.has(assetClass) ? sum + Number(item.current ?? 0) : sum;
        }, 0);
    }

    function scoreDiversification(maxHolding) {
        if (maxHolding <= 40) return 100;
        if (maxHolding <= 50) return 90;
        if (maxHolding <= 60) return 75;
        return 60;
    }

    function scoreReserve(iaum) {
        if (iaum >= 5 && iaum <= 10) return 100;
        if (iaum >= 3 && iaum < 5) return 80;
        if (iaum > 10 && iaum <= 15) return 85;
        return 60;
    }

    function scoreSpeculation(bitq) {
        if (bitq < 5) return 100;
        if (bitq <= 10) return 80;
        return 60;
    }

    function getLogbookDateKey(dateText) {
        const text = String(dateText || "").trim().replace(/\./g, "-").replace(/\//g, "-");
        const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (!match) return null;
        return `${match[1]}-${String(match[2]).padStart(2, "0")}-${String(match[3]).padStart(2, "0")}`;
    }

    function getLatestRefuelDate() {
        const rows = normalizeLogbookRows(riverwatch.logbook || riverwatch.openSeaLogbook || [])
            .map((row, index) => ({
                ...row,
                _index: index,
                _dateKey: getLogbookDateKey(row.date),
                _refuelType: String(row.refuelType || '').trim().toUpperCase()
            }))
            .filter(row => row._dateKey && (row._refuelType === 'REFUEL' || row._refuelType === 'EXTRA_REFUEL'))
            .sort((a, b) => a._dateKey.localeCompare(b._dateKey) || a._index - b._index);
        return rows.length ? rows[rows.length - 1]._dateKey : null;
    }

    function calculateFuelSupplySnapshot(referenceDate = new Date()) {
        const rows = normalizeLogbookRows(riverwatch.logbook || riverwatch.openSeaLogbook || [])
            .map((row, index) => ({ ...row, _index: index, _dateKey: getLogbookDateKey(row.date) }))
            .filter(row => row._dateKey && Number.isFinite(Number(row.principalKRW)))
            .sort((a, b) => a._dateKey.localeCompare(b._dateKey) || a._index - b._index);

        const cfg = (riverwatch.policy || {}).fuelSupply || {};
        const baselineDate = String(cfg.baselineDate || '2026-08-14');
        const firstEvaluationMonth = String(cfg.firstEvaluationMonth || '2026-09');

        // Fuel Supply is a closed-month metric: evaluate the previous calendar month only.
        const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
        const monthKey = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`;
        const planned = Math.max(0, Number((riverwatch.manualConfig || {}).monthlyContributionKRW ?? 0));

        if (monthKey < firstEvaluationMonth) {
            return {
                month: monthKey,
                baselineDate,
                status: 'PENDING',
                plannedRefuelKRW: planned,
                regularRefuelKRW: 0,
                extraRefuelKRW: 0,
                complianceRatio: null,
                score: null
            };
        }

        let regularRefuelKRW = 0;
        let extraRefuelKRW = 0;
        let previousPrincipal = null;

        rows.forEach(row => {
            const principal = Number(row.principalKRW);
            const delta = previousPrincipal === null ? 0 : principal - previousPrincipal;
            const refuelType = String(row.refuelType || '').trim().toUpperCase();

            if (row._dateKey >= baselineDate && row._dateKey.startsWith(monthKey) && delta > 0) {
                if (refuelType === 'REFUEL') regularRefuelKRW += delta;
                if (refuelType === 'EXTRA_REFUEL') extraRefuelKRW += delta;
            }
            previousPrincipal = principal;
        });

        const complianceRatio = planned > 0 ? regularRefuelKRW / planned : null;
        const score = scoreFuelSupply(complianceRatio);

        return {
            month: monthKey,
            baselineDate,
            status: Number.isFinite(score) ? 'FINAL' : 'PENDING',
            plannedRefuelKRW: planned,
            regularRefuelKRW,
            extraRefuelKRW,
            complianceRatio,
            score
        };
    }

    function calculateFuelSupply() {
        const fuel = calculateFuelSupplySnapshot();
        riverwatch.calc.fuelSupply = fuel.score;
        riverwatch.calc.fuelSupplyDetail = fuel;
        return fuel.score;
    }

    function calculateCaptainDiscipline() {
        // Legacy metric retained until STEP 2 Boat Health rewiring.
        return Number((riverwatch.manualConfig || {}).monthlyContributionKRW ?? 0) > 0 ? 100 : 60;
    }

    function getBoatArchetype(growthExposure) {
        const thresholds = riverwatch.policy.boatArchetypeThresholds || {};
        if (growthExposure >= (thresholds.aggressiveGrowth ?? 60)) return "Aggressive Growth Boat";
        if (growthExposure >= (thresholds.balancedGrowth ?? 45)) return "Balanced Growth Boat";
        if (growthExposure >= (thresholds.coreIndex ?? 35)) return "Core Index Boat";
        return "Defensive Boat";
    }

    function scoreEnginePower(ratio) {
        if (!Number.isFinite(ratio)) return null;
        const value = ratio;
        if (value >= 100) return 100;
        if (value >= 95) return 95;
        if (value >= 90) return 85;
        if (value >= 80) return 70;
        return 50;
    }

    function scoreFuelSupply(complianceRatio) {
        if (!Number.isFinite(Number(complianceRatio))) return null;
        const value = Number(complianceRatio);
        if (value >= 0.98) return 100;
        if (value >= 0.95) return 95;
        if (value >= 0.90) return 85;
        if (value >= 0.80) return 70;
        return 50;
    }

    function scoreCalibrationUpper(block, value) {
        if (!block || block.mode !== 'upper' || !Array.isArray(block.rows) || !Number.isFinite(value)) return null;
        const rows = block.rows
            .filter(row => Number.isFinite(row.threshold) && Number.isFinite(row.score))
            .sort((a, b) => a.threshold - b.threshold);
        const matched = rows.find(row => value <= row.threshold);
        return matched ? matched.score : (rows.length ? rows[rows.length - 1].score : null);
    }

    function scoreCalibrationLower(block, value) {
        if (!block || block.mode !== 'lower' || !Array.isArray(block.rows) || !Number.isFinite(value)) return null;
        const rows = block.rows
            .filter(row => Number.isFinite(row.threshold) && Number.isFinite(row.score))
            .sort((a, b) => b.threshold - a.threshold);
        const matched = rows.find(row => value >= row.threshold);
        return matched ? matched.score : (rows.length ? rows[rows.length - 1].score : null);
    }

    function scoreCalibrationState(block, state) {
        if (!block || block.mode !== 'state' || !Array.isArray(block.rows) || !state) return null;
        const key = String(state).trim().toUpperCase();
        const matched = block.rows.find(row => String(row.state || '').trim().toUpperCase() === key);
        return matched && Number.isFinite(matched.score) ? matched.score : null;
    }

    function fedCalibrationState(state) {
        const key = String(state || '').trim();
        const map = {
            cutting: 'CUT',
            cutExpected: 'CUT_EXPECTED',
            pause: 'PAUSE',
            hikingEnded: 'HIKE_ENDED',
            hiking: 'HIKE'
        };
        return map[key] || key.toUpperCase();
    }

    function parseConfigDate(value) {
        if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
        const raw = String(value ?? '').trim();
        if (!raw) return null;
        const normalized = raw.replace(/[.\/]/g, '-').replace(/\s+/g, '');
        const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (!match) return null;
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function isManualSensorFresh(updatedValue, maxAgeDays = 120, referenceDate = new Date()) {
        const updated = parseConfigDate(updatedValue);
        if (!updated) return false;
        const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
        const stamp = new Date(updated.getFullYear(), updated.getMonth(), updated.getDate());
        const ageDays = Math.floor((today - stamp) / 86400000);
        return ageDays >= 0 && ageDays <= Number(maxAgeDays);
    }

    function validScoreWeight(scores, weights) {
        return Object.keys(scores || {}).reduce((sum, key) => {
            const score = scores[key];
            const weight = Number((weights || {})[key] ?? 0);
            return sum + (Number.isFinite(score) && weight > 0 ? weight : 0);
        }, 0);
    }

    function formatTrendState(state) {
        const labels = {
            strongIncreasing: 'STRONG INCREASING',
            increasing: 'INCREASING',
            stable: 'STABLE',
            decreasing: 'DECREASING',
            strongDecreasing: 'STRONG DECREASING'
        };
        return labels[String(state || '').trim()] || String(state || '-').toUpperCase();
    }

    function toFiniteNumber(value) {
        if (value === null || value === undefined || value === "") return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    function scoreFromThreshold(rules, value, fallback = null) {
        if (!Array.isArray(rules) || !Number.isFinite(value)) return fallback;
        const rule = rules.find(item => value <= item.max);
        return rule && Number.isFinite(rule.score) ? rule.score : fallback;
    }

    function scoreFromThresholdInterpolated(rules, value) {
        if (!Array.isArray(rules) || !Number.isFinite(value)) return null;
        const points = rules.filter(item => Number.isFinite(item.max) && Number.isFinite(item.score));
        if (!points.length) return null;
        if (value <= points[0].max) return points[0].score;
        for (let i = 1; i < points.length; i += 1) {
            const lo = points[i - 1];
            const hi = points[i];
            if (value <= hi.max) {
                const ratio = (value - lo.max) / (hi.max - lo.max);
                return lo.score + (hi.score - lo.score) * ratio;
            }
        }
        return points[points.length - 1].score;
    }

    function scoreFromMinThreshold(rules, value, fallback = null) {
        if (!Array.isArray(rules) || !Number.isFinite(value)) return fallback;
        const rule = rules.find(item => value >= item.min);
        return rule && Number.isFinite(rule.score) ? rule.score : fallback;
    }

    function scoreFromMinThresholdInterpolated(rules, value) {
        if (!Array.isArray(rules) || !Number.isFinite(value)) return null;
        const points = rules.filter(item => Number.isFinite(item.min) && Number.isFinite(item.score));
        if (!points.length) return null;
        if (value >= points[0].min) return points[0].score;
        for (let i = 1; i < points.length; i += 1) {
            const hi = points[i - 1];
            const lo = points[i];
            if (value >= lo.min) {
                const ratio = (value - lo.min) / (hi.min - lo.min);
                return lo.score + (hi.score - lo.score) * ratio;
            }
        }
        const fallbackRule = rules.find(item => item.min === -Infinity && Number.isFinite(item.score));
        return fallbackRule ? fallbackRule.score : points[points.length - 1].score;
    }

    function scoreFromState(rules, state, fallback = null) {
        if (!rules || !state || !rules[state] || !Number.isFinite(rules[state].score)) return fallback;
        return rules[state].score;
    }

    function weightedAverage(scores, weights) {
        let weightedSum = 0;
        let weightSum = 0;

        Object.keys(scores).forEach(key => {
            const score = scores[key];
            const weight = Number(weights[key] ?? 0);
            if (Number.isFinite(score) && weight > 0) {
                weightedSum += score * weight;
                weightSum += weight;
            }
        });

        if (weightSum <= 0) return null;
        return weightedSum / weightSum;
    }

    function calculateRiverFavorability(brentPrice) {
        const weights = riverwatch.policy.riverMetricWeights || {};
        const scoring = riverwatch.policy.riverHealthScoring || {};
        const { config, market, dates } = riverInputs(riverwatch.manualConfig, riverwatch.auto);

        const entries = {
            usdkrw: getMatrixByMax(scoring.usdkrw, toFiniteNumber(market.usdkrw)),
            vix: getMatrixByMax(scoring.vix, toFiniteNumber(market.vix)),
            oil: getMatrixByMax(scoring.oilPressure, brentPrice),
            fedRate: getStateMatrix(scoring.fedRateState, config.fedRateState),
            aiCapex: getStateMatrix(scoring.aiCapexTrend, config.aiCapexTrend),
            nvdaDcRevenue: getMatrixByMin(scoring.nvdaDcRevenueGrowth, toFiniteNumber(config.nvdaDcRevenueGrowth)),
            m2: getStateMatrix(scoring.m2Trend, config.m2Trend)
        };

        const growthRaw = weightedMatrixAverage(entries, weights, "growth");
        const defensiveRaw = weightedMatrixAverage(entries, weights, "defensive");

        return {
            growth: normalizeFavorability(growthRaw),
            defensive: normalizeFavorability(defensiveRaw)
        };
    }

    function getMatrixByMax(rules, value) {
        if (!Array.isArray(rules) || typeof value !== "number" || Number.isNaN(value)) return null;
        return rules.find(item => value <= item.max) || null;
    }

    function getMatrixByMin(rules, value) {
        if (!Array.isArray(rules) || typeof value !== "number" || Number.isNaN(value)) return null;
        return rules.find(item => value >= item.min) || null;
    }

    function getStateMatrix(rules, state) {
        if (!rules || !state || !rules[state]) return null;
        return rules[state];
    }

    function weightedMatrixAverage(entries, weights, field) {
        let sum = 0;
        let weightSum = 0;

        Object.keys(entries).forEach(key => {
            const entry = entries[key];
            const weight = Number(weights[key] ?? 0);
            if (entry && typeof entry[field] === "number" && weight > 0) {
                sum += entry[field] * weight;
                weightSum += weight;
            }
        });

        if (weightSum <= 0) return null;
        return sum / weightSum;
    }

    function normalizeFavorability(value) {
        if (!Number.isFinite(value)) return null;
        // Matrix range -3 ~ +3 을 0 ~ 100 으로 변환
        const normalized = ((value + 3) / 6) * 100;
        return Math.round(Math.max(0, Math.min(100, normalized)));
    }

    function buildActionReason() {
        const river = riverwatch.calc.riverHealth;
        const growth = riverwatch.calc.growthFavorability;
        const defensive = riverwatch.calc.defensiveFavorability;
        const status = getRiverStatus(river);
        if (!Number.isFinite(river)) return "River Health is DATA N/A. Verify market inputs before taking action.";

        const guidance = {
            "STRONG CURRENT": "Continue the voyage.",
            "FAVORABLE CURRENT": "Maintain course and keep watch.",
            "MIXED CURRENT": "Review the boat configuration before adapting.",
            "HEAD CURRENT": "Prepare to adapt the boat.",
            "STORM WARNING": "Protect the boat and avoid unnecessary exposure."
        };
        return `River status is ${status}. Growth environment is ${growth ?? "N/A"}, defensive environment is ${defensive ?? "N/A"}. ${guidance[status] || "Keep watch."}`;
    }

    function buildCaptainNote() {
        // Situation only: River (weather), Boat (readiness), Voyage (progress).
        // Assessment and action are shown in Captain's Order.
        const phase = riverwatch.calc.voyagePhase || "BUILD_PHASE";
        const boat = Number(riverwatch.calc.boatHealth ?? 0);

        const riverStatus = getRiverStatus(riverwatch.calc.riverHealth);
        const riverLineMap = {
            "TAILWIND": "Even the sea gets tired of fighting me.",
            "CALM": "Suspiciously uneventful.",
            "HEADWIND": "Here we go again.",
            "ROUGH": "I've had better days at sea.",
            "STORM": "So much for an easy voyage.",
            "PENDING": "The sea hasn't made up its mind yet."
        };
        const riverLine = riverLineMap[riverStatus] || "The sea hasn't made up its mind yet.";

        let boatLine;
        if (phase === "BUILD_PHASE") {
            boatLine = "She's still being built.";
        } else if (boat >= 85) {
            boatLine = "She's steady. For now.";
        } else if (boat >= 70) {
            boatLine = "She's starting to lean.";
        } else {
            boatLine = "She's leaning way too far.";
        }

        let voyageLine;
        if (phase === "OPEN_SEA_REACHED") {
            voyageLine = "We've made Open Sea.";
        } else if (phase === "TARGET_DATE_REACHED") {
            voyageLine = "Time's up. Open Sea isn't.";
        } else if (phase === "OPEN_SEA_APPROACH") {
            voyageLine = "Open Sea is finally getting closer.";
        } else if (phase === "MID_VOYAGE") {
            voyageLine = "Still afloat. That's something.";
        } else if (phase === "EARLY_VOYAGE") {
            voyageLine = "And so it begins.";
        } else {
            voyageLine = "Best finish the boat before calling it a voyage.";
        }

        return [riverLine, boatLine, voyageLine].join("\n");
    }
    function daysBetween(start, end) {
        const a = startOfDay(start);
        const b = startOfDay(end);
        if (!a || !b) return null;
        return Math.max(0, Math.round((b - a) / 86400000));
    }

    function addCalendarDays(date, days) {
        const out = startOfDay(date);
        if (!out) return null;
        out.setDate(out.getDate() + Math.max(0, Math.round(days)));
        return out;
    }

    function formatCalendarDuration(startDate, endDate) {
        const start = startOfDay(startDate);
        const end = startOfDay(endDate);
        if (!start || !end || end < start) return '-';

        let cursor = new Date(start);
        let years = 0;
        let months = 0;

        while (true) {
            const next = new Date(cursor);
            next.setFullYear(next.getFullYear() + 1);
            if (next <= end) {
                cursor = next;
                years += 1;
            } else break;
        }

        while (true) {
            const next = new Date(cursor);
            next.setMonth(next.getMonth() + 1);
            if (next <= end) {
                cursor = next;
                months += 1;
            } else break;
        }

        const days = Math.max(0, Math.round((end - cursor) / 86400000));
        return `${years}y ${String(months).padStart(2, "0")}m ${String(days).padStart(2, "0")}d`;
    }

    function formatSignedCalendarDifference(baseDate, comparisonDate) {
        const base = startOfDay(baseDate);
        const compare = startOfDay(comparisonDate);
        if (!base || !compare) return '-';
        if (base.getTime() === compare.getTime()) return '±0d';

        const positive = compare > base;
        const earlier = positive ? base : compare;
        const later = positive ? compare : base;
        const parts = [];

        let cursor = new Date(earlier);
        let years = 0;
        let months = 0;
        while (true) {
            const next = new Date(cursor);
            next.setFullYear(next.getFullYear() + 1);
            if (next <= later) { cursor = next; years += 1; } else break;
        }
        while (true) {
            const next = new Date(cursor);
            next.setMonth(next.getMonth() + 1);
            if (next <= later) { cursor = next; months += 1; } else break;
        }
        const days = Math.max(0, Math.round((later - cursor) / 86400000));

        if (years) parts.push(`${years}y`);
        if (months) parts.push(`${months}m`);
        if (days || parts.length === 0) parts.push(`${days}d`);
        return `${positive ? '+' : '-'}${parts.join(' ')}`;
    }

    function estimateDaysToTarget(currentAssets, monthlyContribution, annualRate, target) {
        if (![currentAssets, monthlyContribution, annualRate, target].every(Number.isFinite) || target <= 0) return null;
        if (currentAssets >= target) return 0;
        if (monthlyContribution <= 0 && annualRate <= 0) return null;

        const maxDays = Math.round(50 * 365.2425);
        if (projectFutureValue(currentAssets, monthlyContribution, annualRate, 50) < target) return null;

        let low = 0;
        let high = maxDays;
        while (low < high) {
            const mid = Math.floor((low + high) / 2);
            const value = projectFutureValue(currentAssets, monthlyContribution, annualRate, mid / 365.2425);
            if (value >= target) high = mid;
            else low = mid + 1;
        }
        return low;
    }

    function scoreTargetGapRatio(ratio) {
        if (!Number.isFinite(ratio)) return null;
        if (ratio >= 0) return 100;
        return Math.round(Math.max(0, Math.min(100, 100 + ratio * 100)));
    }

    function scoreEtaDeviation(deviationDays, remainingDays) {
        if (!Number.isFinite(deviationDays) || !Number.isFinite(remainingDays)) return null;
        if (deviationDays <= 0) return 100;
        if (remainingDays <= 0) return 0;
        const ratio = deviationDays / remainingDays;
        return Math.round(Math.max(0, Math.min(100, 100 - ratio * 100)));
    }

    function calculateVoyageHealth() {
        const config = riverwatch.manualConfig || {};
        const target = toFiniteNumber(config.openSeaTargetKRW);
        const currentAssets = toFiniteNumber(riverwatch.calc.currentPosition);
        const monthlyContribution = toFiniteNumber(config.monthlyContributionKRW);
        const baseCAGRInput = toFiniteNumber(config.expectedCAGR);
        const targetDate = parseDate(config.targetDate);
        const today = startOfDay(new Date());

        const validCAGR = Number.isFinite(baseCAGRInput) && baseCAGRInput >= 0 && baseCAGRInput <= 30;
        const validInputs = Number.isFinite(target) && target > 0
            && Number.isFinite(currentAssets) && currentAssets >= 0
            && Number.isFinite(monthlyContribution) && monthlyContribution >= 0
            && validCAGR && targetDate;

        if (!validInputs) {
            riverwatch.calc.openSeaTarget = target;
            riverwatch.calc.baseArrival = null;
            riverwatch.calc.adjustedArrival = null;
            riverwatch.calc.voyageDrift = null;
            riverwatch.calc.baseCAGR = validCAGR ? baseCAGRInput / 100 : null;
            riverwatch.calc.riverAdjustment = 0;
            riverwatch.calc.boatAdjustment = 0;
            riverwatch.calc.effectiveCAGR = validCAGR ? baseCAGRInput / 100 : null;
            riverwatch.calc.remainingYears = targetDate ? calculateRemainingYears(config.targetDate) : null;
            riverwatch.calc.remainingDays = targetDate ? daysBetween(today, targetDate) : null;
            riverwatch.calc.remainingTime = targetDate ? formatCalendarDuration(today, targetDate) : '-';
            riverwatch.calc.etaDuration = '-';
            riverwatch.calc.etaDeviationLabel = '-';
            riverwatch.calc.voyageHealth = null;
            riverwatch.calc.voyageDataValid = false;
            return;
        }

        const baseCAGR = baseCAGRInput / 100;
        const remainingYears = calculateRemainingYears(config.targetDate);
        const remainingDays = daysBetween(today, targetDate);
        const adjustedArrival = projectFutureValue(currentAssets, monthlyContribution, baseCAGR, remainingYears);
        const targetGapKRW = adjustedArrival - target;
        const targetGapRatio = targetGapKRW / target;

        const etaDays = estimateDaysToTarget(currentAssets, monthlyContribution, baseCAGR, target);
        const etaDate = Number.isFinite(etaDays) ? addCalendarDays(today, etaDays) : null;
        const etaDeviationDays = Number.isFinite(etaDays) && Number.isFinite(remainingDays)
            ? etaDays - remainingDays
            : null;

        const targetGapScore = scoreTargetGapRatio(targetGapRatio);
        const etaScore = scoreEtaDeviation(etaDeviationDays, remainingDays);
        const health = Math.round(weightedAverage(
            { targetGap: targetGapScore, eta: etaScore },
            { targetGap: 60, eta: 40 }
        ));

        riverwatch.calc.currentPosition = currentAssets;
        riverwatch.calc.openSeaTarget = target;
        riverwatch.calc.baseArrival = adjustedArrival;
        riverwatch.calc.adjustedArrival = adjustedArrival;
        riverwatch.calc.voyageDrift = targetGapRatio * 100;
        riverwatch.calc.targetGapKRW = targetGapKRW;
        riverwatch.calc.targetGapRatio = targetGapRatio;
        riverwatch.calc.targetGapScore = targetGapScore;
        riverwatch.calc.baseCAGR = baseCAGR;
        riverwatch.calc.riverAdjustment = 0;
        riverwatch.calc.boatAdjustment = 0;
        riverwatch.calc.effectiveCAGR = baseCAGR;
        riverwatch.calc.remainingYears = remainingYears;
        riverwatch.calc.remainingDays = remainingDays;
        riverwatch.calc.remainingTime = formatCalendarDuration(today, targetDate);
        riverwatch.calc.etaDays = etaDays;
        riverwatch.calc.etaDate = etaDate;
        riverwatch.calc.etaDeviationDays = etaDeviationDays;
        riverwatch.calc.etaDeviationLabel = etaDate ? formatSignedCalendarDifference(targetDate, etaDate) : '-';
        riverwatch.calc.etaDuration = etaDate ? formatCalendarDuration(today, etaDate) : 'Not estimable';
        riverwatch.calc.etaScore = etaScore;
        riverwatch.calc.eta = etaDate;
        riverwatch.calc.voyageHealth = health;
        riverwatch.calc.voyageDataValid = true;
    }
    function calculateVoyagePhase() {
        const phase = getVoyagePhase();
        riverwatch.calc.voyagePhase = phase;
        riverwatch.calc.extraTimeRequired = calculateExtraTimeRequired();
        riverwatch.calc.requiredMonthlyContribution = calculateRequiredMonthlyContribution();
        // Required CAGR and engine power are already calculated by the boat health engine.
    }

    function getVoyagePhase() {
        const config = riverwatch.manualConfig || {};
        const mode = String(config.voyagePhaseMode || "AUTO").trim().toUpperCase();

        const allowed = new Set([
            "BUILD_PHASE",
            "EARLY_VOYAGE",
            "MID_VOYAGE",
            "OPEN_SEA_APPROACH",
            "OPEN_SEA_REACHED",
            "TARGET_DATE_REACHED"
        ]);

        if (mode && mode !== "AUTO" && allowed.has(mode)) {
            return mode;
        }

        const today = startOfDay(new Date());
        const buildEnd = parseDate(config.portfolioBuildEndDate);
        const targetDate = parseDate(config.targetDate);
        const current = Number(riverwatch.calc.currentPosition ?? 0);
        const target = Number(config.openSeaTargetKRW ?? riverwatch.calc.openSeaTarget ?? 0);

        if (target > 0 && current >= target) {
            setVoyageProgressValues(1, calculateTimeProgress(today, buildEnd, targetDate));
            return "OPEN_SEA_REACHED";
        }

        if (targetDate && today >= targetDate && target > 0 && current < target) {
            setVoyageProgressValues(calculateAssetProgress(current, target), 1);
            return "TARGET_DATE_REACHED";
        }

        if (buildEnd && today < buildEnd) {
            setVoyageProgressValues(calculateAssetProgress(current, target), 0);
            return "BUILD_PHASE";
        }

        const assetProgress = calculateAssetProgress(current, target);
        const timeProgress = calculateTimeProgress(today, buildEnd, targetDate);
        const voyageProgress = clamp01(assetProgress * 0.7 + timeProgress * 0.3);

        riverwatch.calc.assetProgress = Math.round(assetProgress * 1000) / 10;
        riverwatch.calc.timeProgress = Math.round(timeProgress * 1000) / 10;
        riverwatch.calc.voyageProgress = Math.round(voyageProgress * 1000) / 10;

        if (voyageProgress < 0.33) return "EARLY_VOYAGE";
        if (voyageProgress < 0.66) return "MID_VOYAGE";
        return "OPEN_SEA_APPROACH";
    }

    function setVoyageProgressValues(assetProgress, timeProgress) {
        const voyageProgress = clamp01(Number(assetProgress || 0) * 0.7 + Number(timeProgress || 0) * 0.3);
        riverwatch.calc.assetProgress = Math.round(clamp01(assetProgress) * 1000) / 10;
        riverwatch.calc.timeProgress = Math.round(clamp01(timeProgress) * 1000) / 10;
        riverwatch.calc.voyageProgress = Math.round(voyageProgress * 1000) / 10;
    }

    function calculateAssetProgress(current, target) {
        if (!target || target <= 0) return 0;
        return clamp01(Number(current || 0) / target);
    }

    function calculateTimeProgress(today, buildEnd, targetDate) {
        if (!buildEnd || !targetDate || targetDate <= buildEnd) return 0;
        const elapsed = today - buildEnd;
        const total = targetDate - buildEnd;
        return clamp01(elapsed / total);
    }

    function calculateExtraTimeRequired() {
        const config = riverwatch.manualConfig || {};
        const target = Number(config.openSeaTargetKRW ?? riverwatch.calc.openSeaTarget ?? 0);
        const monthlyContribution = Number(config.monthlyContributionKRW ?? 0);
        const effectiveCAGR = Number(riverwatch.calc.effectiveCAGR ?? 0);
        let value = Number(riverwatch.calc.currentPosition ?? 0);

        if (!target || value >= target) return "0y 0m";
        if (monthlyContribution <= 0 && effectiveCAGR <= 0) return "Not estimable";

        const monthlyRate = effectiveCAGR > 0 ? Math.pow(1 + effectiveCAGR, 1 / 12) - 1 : 0;
        let months = 0;
        while (value < target && months < 600) {
            value = value * (1 + monthlyRate) + monthlyContribution;
            months += 1;
        }

        if (months >= 600) return "50y+";
        return formatMonths(months);
    }

    function calculateRequiredMonthlyContribution() {
        const config = riverwatch.manualConfig || {};
        const target = Number(config.openSeaTargetKRW ?? riverwatch.calc.openSeaTarget ?? 0);
        const current = Number(riverwatch.calc.currentPosition ?? 0);
        const effectiveCAGR = Number(riverwatch.calc.effectiveCAGR ?? 0);
        const years = Number(riverwatch.calc.remainingYears ?? 0);
        const months = Math.round(years * 12);

        if (!target || current >= target) return 0;
        if (months <= 0) return null;

        const monthlyRate = effectiveCAGR > 0 ? Math.pow(1 + effectiveCAGR, 1 / 12) - 1 : 0;
        const growthFactor = Math.pow(1 + monthlyRate, months);
        const futureCurrent = current * growthFactor;
        const gap = target - futureCurrent;
        if (gap <= 0) return 0;

        const annuityFactor = monthlyRate > 0
            ? ((growthFactor - 1) / monthlyRate)
            : months;

        if (annuityFactor <= 0) return null;
        return gap / annuityFactor;
    }

    // Required CAGR in percentage points: solve against the existing voyage projection,
    // using Hub-derived current fleet value and the unchanged regular monthly refuel plan.
    function calculateRequiredCAGR() {
        const config = riverwatch.manualConfig || {};
        const target = toFiniteNumber(config.openSeaTargetKRW);
        const current = toFiniteNumber(riverwatch.calc.currentPosition);
        const monthly = toFiniteNumber(config.monthlyContributionKRW);
        const years = calculateRemainingYears(config.targetDate);
        if (![target, current, monthly, years].every(Number.isFinite)
            || target <= 0 || current < 0 || monthly < 0 || years < 0) return null;
        const holdings = riverwatch.portfolio || [];
        if (holdings.some(h => Number(h.quantity ?? h.shares ?? 0) > 0 &&
            (!(getMarketPriceUSD(h.holdingTicker || h.ticker) > 0) || !(Number(riverwatch.auto.usdkrw) > 0)))) return null;
        if (projectFutureValue(current, monthly, 0, years) >= target) return 0;
        if (years <= 0) return null;
        let low = 0, high = 0.5;
        while (projectFutureValue(current, monthly, high, years) < target && high < 1024) high *= 2;
        if (projectFutureValue(current, monthly, high, years) < target) return null;
        for (let i = 0; i < 80; i++) {
            const mid = (low + high) / 2;
            if (projectFutureValue(current, monthly, mid, years) >= target) high = mid;
            else low = mid;
        }
        return high * 100;
    }

    function formatBrentPrice(price) {
        return `${formatNumber(price)} USD`;
    }

    function formatMonthDay(value) {
        if (value === null || value === undefined || value === "") return "";

        // Google Sheet CSV may return dates as 2026.7.27, 2026-07-27,
        // 2026/07/27, or locale-spaced variants such as 2026. 7. 27.
        const parts = String(value).trim().match(/^(?:\d{4})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{1,2})\.?$/);
        if (!parts) return "";

        const month = Number(parts[1]);
        const day = Number(parts[2]);
        if (month < 1 || month > 12 || day < 1 || day > 31) return "";

        return `${month}/${day}`;
    }

    function parseDate(text) {
        if (!text || typeof text !== "string") return null;
        const parts = text.split(".").map(Number);
        if (parts.length < 2 || parts.some(Number.isNaN)) return null;
        const year = parts[0];
        const month = parts[1] || 12;
        const day = parts[2] || 1;
        return new Date(year, month - 1, day);
    }

    function startOfDay(date) {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }

    function clamp01(value) {
        const n = Number(value || 0);
        if (Number.isNaN(n)) return 0;
        return Math.max(0, Math.min(1, n));
    }

    function formatMonths(months) {
        const total = Math.max(0, Math.round(months));
        const y = Math.floor(total / 12);
        const m = total % 12;
        return `${y}y ${m}m`;
    }

    function calculateRemainingYears(targetDate) {
        const target = parseDate(targetDate);
        if (!target) return null;
        const current = startOfDay(new Date());
        const targetEnd = startOfDay(target);
        const remainingMs = Math.max(0, targetEnd - current);
        return remainingMs / (365.2425 * 24 * 60 * 60 * 1000);
    }

    function projectFutureValue(currentAssets, monthlyContribution, annualRate, years) {
        if (![currentAssets, monthlyContribution, annualRate, years].every(Number.isFinite)) return null;
        const exactMonths = Math.max(0, years * 12);
        const wholeMonths = Math.floor(exactMonths);
        const partialMonth = exactMonths - wholeMonths;
        if (exactMonths <= 0) return currentAssets;

        const monthlyRate = Math.pow(1 + annualRate, 1 / 12) - 1;
        let value = currentAssets;

        for (let i = 0; i < wholeMonths; i += 1) {
            value = value * (1 + monthlyRate) + monthlyContribution;
        }

        if (partialMonth > 0) value *= Math.pow(1 + monthlyRate, partialMonth);
        return value;
    }

    function getCagrAdjustment(rules, score) {
        if (!Array.isArray(rules) || typeof score !== "number" || Number.isNaN(score)) return 0;
        const rule = rules.find(item => score >= item.min);
        return rule ? Number(rule.adjustment || 0) : 0;
    }

    function scoreVoyageDrift(drift) {
        if (!Number.isFinite(drift)) return null;
        // Continuous scale: target match = 90. Downside is 1 score per -1% drift;
        // upside is intentionally damped to 0.5 score per +1% drift.
        const raw = drift >= 0 ? 90 + drift * 0.5 : 90 + drift;
        return Math.round(Math.max(0, Math.min(100, raw)));
    }

    function getVoyageStatus(score) {
        return getStatusFromTable(score, "voyage");
    }

    function updateDecisionEngine() {
        const river = Number(riverwatch.calc.riverHealth ?? 0);
        const boat = Number(riverwatch.calc.boatHealth ?? 0);
        const voyage = Number.isFinite(riverwatch.calc.voyageHealth) ? riverwatch.calc.voyageHealth : null;
        const phase = String(riverwatch.calc.voyagePhase || "").toUpperCase();

        let status = "ON COURSE";
        let action = "NO ACTION";

        if (phase === "OPEN_SEA_REACHED") {
            status = "OPEN SEA REACHED";
            action = "PRESERVE COURSE";
        } else if (phase === "TARGET_DATE_REACHED") {
            status = "COURSE RESET";
            action = "RECALCULATE COURSE";
        } else if (phase === "BUILD_PHASE") {
            status = "BUILD PHASE";
            action = "CONTINUE BUILDING";
        } else if (voyage !== null && voyage < 60) {
            status = "RECOVER COURSE";
            action = "INCREASE EFFORT";
        } else if (boat < 70) {
            status = "ADAPT THE BOAT";
            action = "REBALANCE";
        } else if (river < 70) {
            status = "KEEP WATCH";
            action = "REVIEW";
        } else if (phase === "OPEN_SEA_APPROACH") {
            status = "OPEN SEA IN SIGHT";
            action = "HOLD COURSE";
        } else if (river >= 80 && boat >= 85 && voyage !== null && voyage >= 85) {
            status = "ON COURSE";
            action = "NO ACTION";
        } else {
            status = "KEEP WATCH";
            action = "REVIEW";
        }

        riverwatch.calc.status = status;
        riverwatch.calc.recommendedAction = action;
        riverwatch.calc.actionReason = buildDecisionReason(river, boat, voyage, status, action);

        // STEP 1C: record only Captain Order transitions.
        // Fire-and-forget by design: audit persistence must never block dashboard rendering.
        recordCaptainOrderTransition(action);
    }

    function getCaptainOrderStorageKey() {
        return "riverwatch.captainOrder.lastKnown.v1";
    }

    function getStoredCaptainOrder() {
        try {
            const raw = localStorage.getItem(getCaptainOrderStorageKey());
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed && parsed.order ? parsed : null;
        } catch (_) {
            return null;
        }
    }

    function storeCaptainOrder(order, observedAt = new Date().toISOString()) {
        try {
            localStorage.setItem(getCaptainOrderStorageKey(), JSON.stringify({ order, observedAt }));
        } catch (_) {
            // Local persistence failure must not affect navigation.
        }
    }

    function recordCaptainOrderTransition(order) {
        const currentOrder = String(order || "").trim().toUpperCase();
        if (!currentOrder) return;

        const previous = getStoredCaptainOrder();
        if (!previous) {
            // First observation is the local Last Known Order baseline, not a transition.
            storeCaptainOrder(currentOrder);
            riverwatch.calc.captainOrderHistoryState = "BASELINED";
            return;
        }

        if (String(previous.order || "").trim().toUpperCase() === currentOrder) {
            riverwatch.calc.captainOrderHistoryState = "UNCHANGED";
            return;
        }

        const observedAt = new Date().toISOString();
        storeCaptainOrder(currentOrder, observedAt);
        riverwatch.calc.captainOrderHistoryState = "CHANGED";

        // Remote audit writes are intentionally disabled; secure API is read-only.

    }

    function buildDecisionReason(river, boat, voyage, status, action) {
        const phase = riverwatch.calc.voyagePhase || "-";

        if (status === "BUILD PHASE") {
            return `Phase: ${phase}. Portfolio construction phase in progress. Target allocation expected by ${formatBuildPhaseEnd()}. Recommended action: ${action}.`;
        }
        if (status === "OPEN SEA REACHED") {
            return `Phase: ${phase}. Open Sea target has been reached. Recommended action: ${action}.`;
        }
        if (status === "COURSE RESET") {
            return `Phase: ${phase}. Planned target date has passed before reaching Open Sea. Extra time required: ${riverwatch.calc.extraTimeRequired}. Recommended action: ${action}.`;
        }
        if (status === "OPEN SEA IN SIGHT") {
            return `Phase: ${phase}. Open Sea is approaching. Maintain discipline and hold the course.`;
        }
        if (status === "RECOVER COURSE") {
            return `Phase: ${phase}. Voyage Health is ${voyage}. The current plan is materially behind the Open Sea target. Recommended action: ${action}.`;
        }
        if (status === "ADAPT THE BOAT") {
            return `Phase: ${phase}. Boat Health is ${boat}. The boat requires adaptation before pressing forward. Recommended action: ${action}.`;
        }
        if (status === "KEEP WATCH") {
            return `Phase: ${phase}. River ${river}, Boat ${boat}, Voyage ${voyage}. Conditions require observation before adaptation. Recommended action: ${action}.`;
        }
        return `Phase: ${phase}. River ${river}, Boat ${boat}, Voyage ${voyage}. The system remains within course. Continue the voyage.`;
    }

    function isInBuildPhase() {
        const endText = (riverwatch.manualConfig || {}).portfolioBuildEndDate;
        if (!endText || typeof endText !== "string") return false;
        const parts = endText.split(".").map(Number);
        if (parts.length < 3 || parts.some(Number.isNaN)) return false;
        const end = new Date(parts[0], parts[1] - 1, parts[2]);
        const today = new Date();
        const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        return todayStart <= end;
    }

    function formatBuildPhaseEnd() {
        const endText = (riverwatch.manualConfig || {}).portfolioBuildEndDate || "2026.07.31";
        const parts = endText.split(".");
        if (parts.length >= 2) return `${parts[0]}.${parts[1]}`;
        return endText;
    }

    function getRecoveryDisplay() {
        const phase = String(riverwatch.calc.voyagePhase || "").toUpperCase();

        if (phase === "BUILD_PHASE") {
            return {
                mode: "BUILD LOCK",
                eta: `After ${formatBuildPhaseEnd()}`
            };
        }
        if (phase === "OPEN_SEA_REACHED") {
            return { mode: "COMPLETE", eta: "0y 0m" };
        }
        if (phase === "TARGET_DATE_REACHED") {
            return { mode: "COURSE RESET", eta: riverwatch.calc.extraTimeRequired || "-" };
        }
        return { mode: "TIME EXTENSION", eta: riverwatch.calc.extraTimeRequired || "-" };
    }


    function getSectionOpen(key, defaultOpen = false) {
        const saved = localStorage.getItem(key);
        return saved === null ? defaultOpen : saved === "open";
    }

    function setSectionOpen(key, isOpen) {
        localStorage.setItem(key, isOpen ? "open" : "closed");
    }

    function setupBridgeSections() {
        setTrimDeckOpen(getSectionOpen("cab011_trim_deck", false), false);
        syncHealthMatrixSummary();
    }

    function toggleHealthMatrix() {
        const detail = document.getElementById("healthMatrixDetail");
        const nextOpen = detail ? detail.hidden : true;
        setHealthMatrixOpen(nextOpen, true);
    }

    function setHealthMatrixOpen(isOpen, persist = true, selected = "") {
        const card = document.getElementById("healthMatrixCard");
        const detail = document.getElementById("healthMatrixDetail");
        const toggle = document.getElementById("healthMatrixToggle");
        if (card) card.classList.toggle("is-open", isOpen);
        if (detail) {
            const wasOpen = !detail.hidden;
            detail.hidden = !isOpen;
            detail.dataset.activeHealth = isOpen ? selected : "";
            detail.classList.toggle("rw-single-health", isOpen && !!selected);
            detail.querySelectorAll("[data-health-detail]").forEach(section => {
                const wasVisible = wasOpen && !section.hidden;
                const willBeVisible = isOpen && (!selected || section.dataset.healthDetail === selected);
                section.hidden = !!selected && section.dataset.healthDetail !== selected;
                if (!willBeVisible) stopHealthDetailFill(section);
                else if (!wasVisible) playHealthDetailFill(section);
            });
        }
        if (toggle) {
            toggle.setAttribute("aria-expanded", String(isOpen));
            const title = toggle.querySelector(".section-toggle-title");
            const hint = toggle.querySelector(".section-toggle-hint");
            if (title) title.textContent = "Health Matrix";
            if (hint) hint.textContent = isOpen ? "Collapse" : "Expand";
        }
        // Health Matrix is session UI only: ignore historical saved open states.
        document.getElementById("healthMatrixSummary")?.paintCluster?.();
    }

    // Play each meter once, when it actually comes into the viewport.
    function stopHealthDetailFill(section) {
        section.rwFillObserver?.disconnect();
        section.rwFillObserver = null;
        section.querySelectorAll(".rw-health-meter-fill").forEach(fill => {
            fill.classList.remove("rw-fill-pending", "rw-fill-enter");
            fill.style.removeProperty("--rw-entry-delay");
        });
    }

    function playHealthDetailFill(section) {
        stopHealthDetailFill(section);
        const fills = [...section.querySelectorAll(".rw-health-meter:not(.rw-meter-unknown) .rw-health-meter-fill")];
        if (!fills.length) return;
        fills.forEach((fill, i) => {
            fill.style.setProperty("--rw-entry-delay", (100 + i * 60) + "ms");
            fill.classList.add("rw-fill-pending");
        });
        const start = fill => {
            if (!fill.classList.contains("rw-fill-pending")) return;
            fill.classList.remove("rw-fill-pending");
            fill.classList.add("rw-fill-enter");
        };
        if (typeof IntersectionObserver === "undefined") {
            fills.forEach(start);
            return;
        }
        // Observe the unscaled meter track, not its initially empty fill.
        const observer = new IntersectionObserver(entries => {
            if (section.rwFillObserver !== observer) return;
            entries.forEach(entry => {
                if (!entry.isIntersecting || entry.intersectionRatio <= 0) return;
                const fill = entry.target.querySelector(".rw-health-meter-fill");
                if (fill) start(fill);
                observer.unobserve(entry.target);
            });
        }, { threshold: 0.15 });
        section.rwFillObserver = observer;
        fills.forEach(fill => observer.observe(fill.parentElement));
    }

    function syncHealthMatrixSummary() {
        const voyage = document.getElementById("voyageHealth")?.textContent || "--";
        const river = document.getElementById("riverHealth")?.textContent || "--";
        const boat = document.getElementById("boatHealth")?.textContent || "--";
        const voyageStatus = document.getElementById("voyageStatus")?.textContent || "--";
        const riverStatus = document.getElementById("riverStatus")?.textContent || "--";
        const boatStatus = document.getElementById("boatStatus")?.textContent || "--";

        setText("summaryVoyageHealth", voyage);
        setText("summaryRiverHealth", river);
        setText("summaryBoatHealth", boat);
        setText("summaryVoyageStatus", stripScoreSuffix(voyageStatus));
        setText("summaryRiverStatus", stripScoreSuffix(riverStatus));
        setText("summaryBoatStatus", stripScoreSuffix(boatStatus));
        applyHealthSemanticClass("summaryVoyageStatus", Number(voyage));
        applyHealthSemanticClass("summaryRiverStatus", Number(river));
        applyHealthSemanticClass("summaryBoatStatus", Number(boat));
    }

    function stripScoreSuffix(value) {
        return String(value || "--").replace(/\s*\([^)]*\)\s*$/, "");
    }

    function toggleTrimDeck() {
        const detail = document.getElementById("trimDeckDetail");
        const nextOpen = detail ? detail.hidden : true;
        setTrimDeckOpen(nextOpen, true);
    }

    function setTrimDeckOpen(isOpen, persist = true) {
        const deck = document.getElementById("trimDeckList");
        const detail = document.getElementById("trimDeckDetail");
        const toggle = document.getElementById("trimDeckToggle");
        if (deck) deck.classList.toggle("is-open", isOpen);
        if (detail) detail.hidden = !isOpen;
        if (toggle) {
            toggle.setAttribute("aria-expanded", String(isOpen));
            const title = toggle.querySelector(".section-toggle-title");
            const hint = toggle.querySelector(".section-toggle-hint");
            if (title) title.textContent = `${isOpen ? "▴" : "▾"} Trim Deck`;
            if (hint) hint.textContent = isOpen ? "Collapse" : "Tap to inspect";
        }
        if (persist) setSectionOpen("cab011_trim_deck", isOpen);
    }

    function renderDashboard() {
        renderTopbar();
        renderMission();
        renderVoyageHealth();
        renderRiverHealth();
        renderBoatHealth();
        renderHealthDetailConsole();
        renderCaptainBridge();
        renderBoatyard();
        renderOpenSeaLogbook();
        setupBridgeSections();
        updateHealthMatrixSummary();
        initHealthMatrixState();
        renderDigitalCluster();
    }

    function renderTopbar() {
        setText("lastSync", riverwatch.auto.lastSync);

        const source = riverwatch.auto.dataSource || "OFFLINE";
        const sourceEl = document.getElementById("dataSource");

        if (sourceEl) {
            sourceEl.innerText = source;
            sourceEl.className = source.toLowerCase();
        }

        const detailEl = document.getElementById("syncDetail");
        if (detailEl) {
            detailEl.innerText = formatSyncDetail();
        }

        renderRiverWatchHud();
    }

    function getLatestHeaderStateTrend() {
        const rows = normalizeLogbookRows(riverwatch.logbook || riverwatch.openSeaLogbook || [])
            .filter(row => row && row.date)
            .sort((a, b) => (parseDateSafe(a.date) || 0) - (parseDateSafe(b.date) || 0));
        const latest = rows[rows.length - 1] || {};
        const validStates = new Set(['TAILWIND','CALM','HEADWIND','ROUGH','STORM']);
        const validTrends = new Set(['STRONG_DOWN','DOWN','STABLE','UP','STRONG_UP']);
        return {
            state: validStates.has(latest.voyageState) ? latest.voyageState : 'CALM',
            trend: validTrends.has(latest.trend) ? latest.trend : 'STABLE'
        };
    }


    function getMobileHeaderConfig() {
        return window.RIVERWATCH_MOBILE_HEADER_CONFIG || null;
    }

    function applyMobileHeaderConfig() {
        const cfg = getMobileHeaderConfig();
        if (!cfg || window.innerWidth > 640) return;

        const topbar = document.querySelector('.topbar');
        if (topbar && cfg.header?.height) {
            topbar.style.setProperty('height', `${cfg.header.height}px`, 'important');
            topbar.style.setProperty('min-height', `${cfg.header.height}px`, 'important');
        }
        const scene = document.querySelector('.rw-mobile-header-scene');
        const commonUi = document.querySelector('.rw-mobile-common-ui');
        if (scene && cfg.header?.height) scene.style.height = `${cfg.header.height}px`;
        if (commonUi && cfg.header?.height) commonUi.style.height = `${cfg.header.height}px`;

        const setPlace=(sel,c,baseWidthRatio)=>{
            const el=document.querySelector(sel); if(!el||!c)return;
            el.style.width=`${baseWidthRatio*100}%`;
            el.style.transform=`translate(calc(-50% + ${c.x}px),calc(-50% + ${c.y}px)) scale(${c.scale})`;
            if(el.parentElement) el.parentElement.style.zIndex=String(c.zIndex);
        };
        setPlace('.rw-mobile-boat-place',cfg.boat,cfg.boat?.baseWidthRatio ?? .37);
        setPlace('.rw-mobile-front-place',cfg.frontWave,cfg.frontWave?.baseWidthRatio ?? 1);
        setPlace('.rw-mobile-rear-place',cfg.rearWave,cfg.rearWave?.baseWidthRatio ?? 1);

        const boatMotion=document.querySelector('.rw-mobile-boat-motion');
        if(boatMotion&&cfg.boat){
            boatMotion.style.transformOrigin=`${cfg.boat.originX ?? 50}% ${cfg.boat.originY ?? 82}%`;
            const a=cfg.boat.animation||{};
            boatMotion.style.setProperty('--rw-drift-x',`${a.driftX ?? 5}px`);
            boatMotion.style.setProperty('--rw-float-y',`${a.floatY ?? 10}px`);
            boatMotion.style.setProperty('--rw-pitch',`${a.pitch ?? 2}deg`);
            boatMotion.style.animationDuration=`${a.duration ?? 3}s`;
            boatMotion.style.animationTimingFunction=a.easing||'ease-in-out';
        }
        const applyWaveMotion=(sel,c)=>{const el=document.querySelector(sel);if(!el||!c)return;const a=c.animation||{};el.style.setProperty('--rw-drift-x',`${a.driftX ?? 0}px`);el.style.setProperty('--rw-float-y',`${a.floatY ?? 0}px`);el.style.setProperty('--rw-scale-pulse',String(a.scalePulse ?? 0));el.style.animationDuration=`${a.duration ?? 5}s`;el.style.animationTimingFunction=a.easing||'ease-in-out';};
        applyWaveMotion('.rw-mobile-front-motion',cfg.frontWave);
        applyWaveMotion('.rw-mobile-rear-motion',cfg.rearWave);

        const ui=cfg.commonUI;
        if(commonUi&&ui){
            commonUi.style.zIndex=String(ui.zIndex);
            const p=commonUi.querySelector('.rw-mobile-common-ui-place'); if(p)p.style.transform=`translate(${ui.x}px,${ui.y}px) scale(${ui.scale})`;
            const symbol=commonUi.querySelector('.rw-mobile-header-symbol'); if(symbol&&ui.symbol){symbol.style.width=`${ui.symbol.size}px`;symbol.style.height=`${ui.symbol.size}px`;symbol.style.transform=`translate(${ui.symbol.x}px,${ui.symbol.y}px)`;}
            const brand=commonUi.querySelector('.rw-mobile-header-brand-copy'); if(brand&&ui.brand)brand.style.transform=`translateX(${ui.brand.x}px)`;
            const sync=commonUi.querySelector('.rw-mobile-header-sync'); if(sync&&ui.sync){sync.style.left=`${ui.sync.x}px`;sync.style.top=`${ui.sync.y}px`;}
            // Retry is intentionally flow-attached to the Sync row. Independent X/Y is ignored in production
            // so font metrics and viewport width cannot separate or overlap the status action.
            const retry=commonUi.querySelector('.rw-mobile-header-retry'); if(retry){retry.style.left='auto';retry.style.top='auto';}
        }

        const layerMap={darkCloud:'.rw-mobile-darkcloud-layer',rain:'.rw-mobile-rain-layer',lightning:'.rw-mobile-lightning-layer',cloud:'.rw-mobile-cloud-layer',birds:'.rw-mobile-birds-layer'};
        Object.entries(cfg.trend?.layers||{}).forEach(([key,c])=>{
            const layer=document.querySelector(layerMap[key]); if(!layer)return;
            layer.style.zIndex=String(c.zIndex);
            const place=layer.querySelector('.rw-mobile-trend-place'); if(place){place.style.right='0';place.style.left='auto';place.style.top='0';place.style.transformOrigin='100% 0';place.style.transform=`translate3d(${-c.x}px,${c.y}px,0) scale(${c.scale})`;}
            const img=layer.querySelector('img'); if(img)img.style.opacity=String(c.opacity);
            const motion=layer.querySelector('[class$="-motion"]'); if(motion){motion.style.setProperty('--rw-drift-x',`${c.driftX ?? 0}px`);motion.style.setProperty('--rw-float-y',`${c.floatY ?? 0}px`);motion.style.animationDuration=`${c.duration ?? 5}s`;}
        });
    }


    const RIVERWATCH_SCENE_STATES = ['TAILWIND','CALM','HEADWIND','ROUGH','STORM'];
    const RIVERWATCH_SCENE_TRENDS = ['STRONG_DOWN','DOWN','STABLE','UP','STRONG_UP'];

    function getIntroRoundRobinStateTrend(date = new Date()) {
        const day = Number(date.getDate()) || 1;
        const index = (day - 1) % 25;
        return {
            state: RIVERWATCH_SCENE_STATES[Math.floor(index / 5)],
            trend: RIVERWATCH_SCENE_TRENDS[index % 5],
            index
        };
    }

    function applyIntroSceneConfig() {
        const cfg = getMobileHeaderConfig();
        const scene = document.getElementById('rwIntroScene');
        if (!cfg || !scene) return;

        const setPlace = (selector, c, baseWidthRatio) => {
            const el = scene.querySelector(selector);
            if (!el || !c) return;
            el.style.width = `${baseWidthRatio * 100}%`;
            el.style.transform = `translate(calc(-50% + ${c.x}px),calc(-50% + ${c.y}px)) scale(${c.scale})`;
            if (el.parentElement) el.parentElement.style.zIndex = String(c.zIndex);
        };
        setPlace('.rw-intro-boat-place', cfg.boat, cfg.boat?.baseWidthRatio ?? .37);
        setPlace('.rw-intro-front-place', cfg.frontWave, cfg.frontWave?.baseWidthRatio ?? 1);
        setPlace('.rw-intro-rear-place', cfg.rearWave, cfg.rearWave?.baseWidthRatio ?? 1);

        const boatMotion = scene.querySelector('.rw-intro-boat-motion');
        if (boatMotion && cfg.boat) {
            boatMotion.style.transformOrigin = `${cfg.boat.originX ?? 50}% ${cfg.boat.originY ?? 82}%`;
            const a = cfg.boat.animation || {};
            boatMotion.style.setProperty('--rw-drift-x', `${a.driftX ?? 5}px`);
            boatMotion.style.setProperty('--rw-float-y', `${a.floatY ?? 10}px`);
            boatMotion.style.setProperty('--rw-pitch', `${a.pitch ?? 2}deg`);
            boatMotion.style.animationDuration = `${a.duration ?? 3}s`;
            boatMotion.style.animationTimingFunction = a.easing || 'ease-in-out';
        }
        const applyWaveMotion = (selector, c) => {
            const el = scene.querySelector(selector);
            if (!el || !c) return;
            const a = c.animation || {};
            el.style.setProperty('--rw-drift-x', `${a.driftX ?? 0}px`);
            el.style.setProperty('--rw-float-y', `${a.floatY ?? 0}px`);
            el.style.setProperty('--rw-scale-pulse', String(a.scalePulse ?? 0));
            el.style.animationDuration = `${a.duration ?? 5}s`;
            el.style.animationTimingFunction = a.easing || 'ease-in-out';
        };
        applyWaveMotion('.rw-intro-front-motion', cfg.frontWave);
        applyWaveMotion('.rw-intro-rear-motion', cfg.rearWave);

        const layerMap = {
            darkCloud: '.rw-intro-darkcloud-layer',
            rain: '.rw-intro-rain-layer',
            lightning: '.rw-intro-lightning-layer',
            cloud: '.rw-intro-cloud-layer',
            birds: '.rw-intro-birds-layer'
        };
        Object.entries(cfg.trend?.layers || {}).forEach(([key, c]) => {
            const layer = scene.querySelector(layerMap[key]);
            if (!layer) return;
            layer.style.zIndex = String(c.zIndex);
            const place = layer.querySelector('.rw-intro-trend-place');
            if (place) {
                place.style.right = '0';
                place.style.left = 'auto';
                place.style.top = '0';
                place.style.transformOrigin = '100% 0';
                place.style.transform = `translate3d(${-c.x}px,${c.y}px,0) scale(${c.scale})`;
            }
            const img = layer.querySelector('img');
            if (img) img.style.opacity = String(c.opacity);
            const motion = layer.querySelector('[class$="-motion"]');
            if (motion) {
                motion.style.setProperty('--rw-drift-x', `${c.driftX ?? 0}px`);
                motion.style.setProperty('--rw-float-y', `${c.floatY ?? 0}px`);
                motion.style.animationDuration = `${c.duration ?? 5}s`;
            }
        });
    }

    function renderIntroSceneRoundRobin(date = new Date()) {
        const scene = document.getElementById('rwIntroScene');
        const boat = document.getElementById('rwIntroBoat');
        const front = document.getElementById('rwIntroFrontWave');
        if (!scene || !boat || !front) return;

        applyIntroSceneConfig();
        const { state, trend, index } = getIntroRoundRobinStateTrend(date);
        scene.dataset.state = state;
        scene.dataset.trend = trend;
        scene.dataset.roundRobinIndex = String(index + 1);

        const boatAssets = {
            TAILWIND:'assets/scene-header/boats/Boat_tailwind_1254_1254_Cyan.png',
            CALM:'assets/scene-header/boats/Boat_calm_1254_1254_Cyan.png',
            HEADWIND:'assets/scene-header/boats/Boat_headwind_1254_1254_Cyan.png',
            ROUGH:'assets/scene-header/boats/Boat_rough_1254_1254_Cyan.png',
            STORM:'assets/scene-header/boats/Boat_storm_1254_1254_Cyan.png'
        };
        const frontAssets = {
            TAILWIND:'assets/scene-header/front-waves/Front_Wave_Tailwind.png',
            CALM:'assets/scene-header/front-waves/Front_Wave_Calm.png',
            HEADWIND:'assets/scene-header/front-waves/Front_Wave_Headwind.png',
            ROUGH:'assets/scene-header/front-waves/Front_Wave_Rough.png',
            STORM:'assets/scene-header/front-waves/Front_Wave_Storm.png'
        };
        boat.src = boatAssets[state];
        front.src = frontAssets[state];

        const composition = getMobileHeaderConfig()?.trend?.composition || {
            STRONG_DOWN:['darkCloud','rain','lightning'],
            DOWN:['darkCloud','rain'],
            STABLE:['darkCloud'],
            UP:['cloud'],
            STRONG_UP:['cloud','birds']
        };
        const active = new Set(composition[trend] || []);
        const layers = {
            darkCloud: scene.querySelector('.rw-intro-darkcloud-layer'),
            rain: scene.querySelector('.rw-intro-rain-layer'),
            lightning: scene.querySelector('.rw-intro-lightning-layer'),
            cloud: scene.querySelector('.rw-intro-cloud-layer'),
            birds: scene.querySelector('.rw-intro-birds-layer')
        };
        Object.entries(layers).forEach(([key, el]) => {
            if (el) el.style.display = active.has(key) ? 'block' : 'none';
        });
    }

    function renderMobileSceneHeader() {
        applyMobileHeaderConfig();
        const boat = document.getElementById('rwMobileBoat');
        const front = document.getElementById('rwMobileFrontWave');
        if (!boat || !front) return;

        const { state, trend } = getLatestHeaderStateTrend();
        const boatAssets = {
            TAILWIND:'assets/scene-header/boats/Boat_tailwind_1254_1254_Cyan.png',
            CALM:'assets/scene-header/boats/Boat_calm_1254_1254_Cyan.png',
            HEADWIND:'assets/scene-header/boats/Boat_headwind_1254_1254_Cyan.png',
            ROUGH:'assets/scene-header/boats/Boat_rough_1254_1254_Cyan.png',
            STORM:'assets/scene-header/boats/Boat_storm_1254_1254_Cyan.png'
        };
        const frontAssets = {
            TAILWIND:'assets/scene-header/front-waves/Front_Wave_Tailwind.png',
            CALM:'assets/scene-header/front-waves/Front_Wave_Calm.png',
            HEADWIND:'assets/scene-header/front-waves/Front_Wave_Headwind.png',
            ROUGH:'assets/scene-header/front-waves/Front_Wave_Rough.png',
            STORM:'assets/scene-header/front-waves/Front_Wave_Storm.png'
        };
        boat.src = boatAssets[state];
        front.src = frontAssets[state];

        const composition = getMobileHeaderConfig()?.trend?.composition || {
            STRONG_DOWN:['darkCloud','rain','lightning'],
            DOWN:['darkCloud','rain'],
            STABLE:['darkCloud'],
            UP:['cloud'],
            STRONG_UP:['cloud','birds']
        };
        const active = new Set(composition[trend] || []);
        const layers = {
            darkCloud:document.querySelector('.rw-mobile-darkcloud-layer'),
            rain:document.querySelector('.rw-mobile-rain-layer'),
            lightning:document.querySelector('.rw-mobile-lightning-layer'),
            cloud:document.querySelector('.rw-mobile-cloud-layer'),
            birds:document.querySelector('.rw-mobile-birds-layer')
        };
        Object.entries(layers).forEach(([key, el]) => { if (el) el.style.display = active.has(key) ? 'block' : 'none'; });

        const mobileSync = document.getElementById('rwMobileLastSync');
        if (mobileSync) mobileSync.textContent = riverwatch.auto.lastSync || '';
        const mobileSource = document.getElementById('rwMobileDataSource');
        if (mobileSource) {
            const src = riverwatch.auto.dataSource || "OFFLINE";
            mobileSource.textContent = src;
            mobileSource.className = 'rw-mobile-online ' + src.toLowerCase();
        }
    }

    function formatSyncDetail() {
        const status = riverwatch.auto.syncStatus || {};
        const labels = [
            ["MarketData", "MKT"],
            ["Portfolio", "PORT"],
            ["ManualConfig", "CFG"]
        ];

        return labels.map(([key, label]) => {
            if (status[key] === true) return `${label} OK`;
            if (status[key] === false) return `${label} FAIL`;
            return `${label} --`;
        }).join(" · ");
    }

    function getDoctrineCompliance() {
        const value = String(riverwatch.calc.doctrineCompliance || '').trim().toUpperCase();
        if (value === 'ALIGNED') return { label: 'ALIGNED', className: 'aligned' };
        if (value === 'VIOLATION') return { label: 'VIOLATION', className: 'breached' };
        // STEP 1C deliberately does not infer compliance from Boat Health.
        // Until the monthly audit source is connected, show an explicit pending state.
        return { label: 'PENDING', className: 'unknown' };
    }

    function renderMission() {
        setText("mission", riverwatch.const.mission);
        setText("status", riverwatch.calc.status);

        const doctrine = getDoctrineCompliance();
        riverwatch.calc.doctrineCompliance = doctrine.label;
        setText("doctrineCompliance", doctrine.label);
        const doctrineDate = (riverwatch.manualConfig || {}).doctrineComplianceUpdated
            ?? (riverwatch.manualConfig || {}).doctrineComplianceDate
            ?? riverwatch.calc.doctrineComplianceUpdated
            ?? riverwatch.calc.doctrineComplianceDate;
        const doctrineDateLabel = formatDisplayDate(doctrineDate);
        setText("doctrineComplianceDateMeta", doctrineDateLabel ? `(${doctrineDateLabel})` : "(-)");
        const doctrineEl = document.getElementById("doctrineCompliance");
        if (doctrineEl) doctrineEl.className = "mission-kpi-value doctrine-status " + doctrine.className;

        const statusEl = document.getElementById("status");
        if (statusEl) statusEl.className = "mission-kpi-value " + getMissionStatusClass(riverwatch.calc.status);
    }

    function getMissionStatusClass(status) {
        const value = String(status || "").toUpperCase();
        if (!value || value === "--" || value.includes("UNKNOWN") || value.includes("N/A")) return "unknown";
        if (value.includes("RECOVER") || value.includes("LOST") || value.includes("CRITICAL")) return "recover";
        if (value.includes("ADAPT") || value.includes("CORRECTION") || value.includes("REBAL") || value.includes("COURSE RESET")) return "adapt";
        if (value.includes("BUILD") || value.includes("WATCH")) return "watch";
        return "";
    }

    function renderVoyageHealth() {
        const current = Number(riverwatch.calc.currentPosition);
        const target = Number(riverwatch.calc.openSeaTarget);
        const progressPct = Number.isFinite(current) && Number.isFinite(target) && target > 0
            ? (current / target) * 100
            : null;

        setText("voyageHealth", scoreText(riverwatch.calc.voyageHealth));
        setText("voyageStatus", getVoyageStatus(riverwatch.calc.voyageHealth));
        applyHealthSemanticClass("voyageStatus", riverwatch.calc.voyageHealth);

        const currentValueLabel = document.getElementById('currentValueLabel');
        if (currentValueLabel) {
            currentValueLabel.innerHTML = Number.isFinite(progressPct)
                ? `<span class="label-primary">Current Value</span> <small class="label-meta">(${progressPct.toFixed(1)}%)</small>`
                : '<span class="label-primary">Current Value</span>';
        }

        setText("currentPosition", formatKRWValueM(current));

        const targetDateLabel = formatDisplayDate((riverwatch.manualConfig || {}).targetDate) || '-';
        const remainingDaysLabel = formatDayCount(riverwatch.calc.remainingDays);
        setText("targetDateStatus", `(${targetDateLabel})`);
        setText("remainingTime", remainingDaysLabel);

        setText("adjustedArrival", formatKRWValueM(riverwatch.calc.adjustedArrival));
        setText("openSeaTarget", formatKRWValueM(target));
        setHTML("voyageGap", formatTargetGapKRWHTML(riverwatch.calc.targetGapKRW));

        const etaDaysLabel = formatDayCount(riverwatch.calc.etaDays, 'Not estimable');
        const etaDateLabel = riverwatch.calc.etaDate ? formatDisplayDate(riverwatch.calc.etaDate) : '-';
        const etaDeviationLabel = formatSignedDayDelta(riverwatch.calc.etaDeviationDays);
        setText("etaMetaStatus", etaDateLabel !== '-' ? `(${etaDateLabel}, ${etaDeviationLabel.replace(/^\(|\)$/g, '')})` : '-');
        setText("etaExtension", etaDaysLabel);
    }

    function renderRiverHealth() {
        setText("riverHealth", scoreText(riverwatch.calc.riverHealth));
        const riverState = getRiverStatus(riverwatch.calc.riverHealth);
        const environment = getRiverEnvironmentLabel(riverwatch.calc.riverHealth);
        setText("riverStatus", environment ? `${riverState} · ${environment}` : riverState);
        applyHealthSemanticClass("riverStatus", riverwatch.calc.riverHealth);

        const list = document.getElementById("riverMetricList");
        if (!list) return;
        list.innerHTML = "";

        const scores = riverwatch.calc.riverMetricScores || {};
        const { config, market, dates } = riverInputs(riverwatch.manualConfig, riverwatch.auto);
        const fxAsOf = formatDisplayDate(market.fxAsOf);
        const brentAsOf = formatDisplayDate(config.BrentPriceAsOf ?? config.brentPriceAsOf);
        const freshness = riverwatch.calc.riverMetricFreshness || {};
        const aiDate = formatDisplayDate(config.aiCapexUpdated);
        const nvdaDate = formatDisplayDate(config.nvdaDcRevenueUpdated);

        const dated = (label, id) => dates[id] ? label + ' <small class="label-meta">(' + dates[id].replaceAll("-", ".") + ")</small>" : label;
        const metrics = [
            { label: `USD/KRW${fxAsOf ? ` <small class="label-meta">(${fxAsOf})</small>` : ""}`, value: formatFixedNumber(market.usdkrw, 2), score: scores.usdkrw },
            { label: `BRENT${brentAsOf ? ` <small class="label-meta">(${brentAsOf})</small>` : ""}`, value: formatBrentPrice(riverwatch.calc.brentPrice), score: scores.oil },
            { label: dated("FED", "OW37D"), value: String(config.fedRateState || "-").toUpperCase(), score: scores.fedRate },
            { label: dated("M2", "OW38D"), value: formatTrendState(config.m2Trend), score: scores.m2 },
            { label: dated("VIX", "OW13"), value: dates.OW13 ? formatFixedNumber(market.vix, 2) : formatInteger(market.vix), score: scores.vix },
            {
                label: freshness.aiCapex === false ? "AI CAPEX <small class=\"label-meta stale-meta\">(STALE)</small>" : `AI CAPEX${aiDate ? ` <small class="label-meta">(${aiDate})</small>` : ""}`,
                value: formatTrendState(config.aiCapexTrend),
                score: freshness.aiCapex === false ? null : scores.aiCapex,
                stale: freshness.aiCapex === false
            },
            {
                label: freshness.nvdaDcRevenue === false ? "NVDA DC Rev <small class=\"label-meta stale-meta\">(STALE)</small>" : `NVDA DC Rev${nvdaDate ? ` <small class="label-meta">(${nvdaDate})</small>` : ""}`,
                value: formatPercentValue(toFiniteNumber(config.nvdaDcRevenueGrowth)),
                score: freshness.nvdaDcRevenue === false ? null : scores.nvdaDcRevenue,
                stale: freshness.nvdaDcRevenue === false
            }
        ];

        metrics.forEach(metric => {
            const row = document.createElement("div");
            if (metric.stale) row.classList.add("metric-stale");
            row.dataset.rwScore = toFiniteNumber(metric.score) ?? "";
            row.innerHTML = `<span class="label-with-meta">${metric.label}</span><b>${metric.value} ${metricScoreHTML(metric.score)}</b>`;
            list.appendChild(row);
        });
    }

    function getEnginePowerLabel(score) {
        if (!Number.isFinite(Number(score))) return 'PENDING';
        const value = Number(score);
        if (value >= 100) return 'SUFFICIENT';
        if (value >= 95) return 'NEAR REQUIRED';
        if (value >= 85) return 'BELOW REQUIRED';
        if (value >= 70) return 'LOW POWER';
        return 'CRITICAL';
    }

    function getFuelSupplyLabel(score) {
        if (!Number.isFinite(Number(score))) return 'PENDING';
        const value = Number(score);
        if (value >= 100) return 'ON PLAN';
        if (value >= 95) return 'NEAR PLAN';
        if (value >= 85) return 'BELOW PLAN';
        if (value >= 70) return 'SHORTFALL';
        return 'CRITICAL';
    }

    function renderBoatHealth() {
        setText("boatHealth", riverwatch.calc.boatHealth);
        setText("boatStatus", getBoatStatus(riverwatch.calc.boatHealth));
        applyHealthSemanticClass("boatStatus", riverwatch.calc.boatHealth);

        const engineRaw = riverwatch.calc.enginePowerScore;
        const engineScore = (engineRaw === null || engineRaw === undefined || engineRaw === '') ? null : Number(engineRaw);
        setMetricStatusHTML("enginePower", Number.isFinite(engineScore) ? getEnginePowerLabel(engineScore) : 'PENDING', engineScore, Number.isFinite(engineScore) ? '' : 'metric-pending');

        const latestRefuelDate = formatDisplayDate(getLatestRefuelDate());
        const fuelLabel = document.getElementById("fuelSupplyLabel");
        if (fuelLabel) fuelLabel.innerHTML = `<span class="label-primary">FUEL SUPPLY</span> <small class="label-meta">(${latestRefuelDate || '-'})</small>`;

        const fuelRaw = riverwatch.calc.fuelSupply;
        const fuelScore = (fuelRaw === null || fuelRaw === undefined || fuelRaw === '') ? null : Number(fuelRaw);
        setMetricStatusHTML("fuelSupply", Number.isFinite(fuelScore) ? getFuelSupplyLabel(fuelScore) : 'PENDING', fuelScore, Number.isFinite(fuelScore) ? '' : 'metric-pending');

        const trimRaw = riverwatch.calc.trimBalance;
        const trim = (trimRaw === null || trimRaw === undefined || trimRaw === '') ? null : Number(trimRaw);
        setMetricStatusHTML("allocationAlignment", Number.isFinite(trim) ? getAlignmentLabel(trim) : 'PENDING', trim, Number.isFinite(trim) ? '' : 'metric-pending');

        const fitRaw = riverwatch.calc.riverFit;
        const fit = (fitRaw === null || fitRaw === undefined || fitRaw === '') ? null : Number(fitRaw);
        setMetricStatusHTML("riverSuitability", Number.isFinite(fit) ? getSuitabilityLabel(fit) : 'PENDING', fit, Number.isFinite(fit) ? '' : 'metric-pending');
    }

    function renderAllocation() {
        const list = document.getElementById("allocationList");
        if (!list) return;

        list.innerHTML = "";

        (riverwatch.calc.allocationHoldings || []).forEach(item => {
            const target = Number(item.target ?? 0);
            const current = Number(item.current ?? 0);
            const delta = current - target;
            const status = getAllocationStatusForItem(item);
            const label = item.displayLabel || item.label || item.ticker;

            const row = document.createElement("div");
            row.className = "holding-row";
            row.innerHTML = `
                <span>${formatTicker(label)}</span>
                <span>${current.toFixed(1)}%</span>
                <span>${target.toFixed(1)}%</span>
                <span>${formatSignedFixed(delta, 1, true)}%</span>
                <span class="badge ${status.className}">${status.label}</span>
            `;
            list.appendChild(row);
        });
    }

    function renderCaptainBridge() {
        setHTML("bridgeCaptainNote", formatBridgeNote(riverwatch.calc.captainNote || "-"));
        setText("bridgeOrder", riverwatch.calc.recommendedAction || "-");
        const orderEl = document.getElementById("bridgeOrder");
        if (orderEl) orderEl.className = "bridge-order-value " + getOrderSemanticClass(riverwatch.calc.recommendedAction);
        setHTML("bridgeOrderRationale", formatBridgeNote(buildOrderRationale()));
        renderCaptainBridgeConsole();
    }

    // Captain's Bridge: situation briefing -> existing decision; no decision rules changed.
    function renderCaptainBridgeConsole() {
        const note = document.getElementById("bridgeCaptainNote");
        const order = document.getElementById("bridgeOrder");
        const card = note?.closest(".bridge-card");
        const grid = note?.closest(".bridge-grid");
        const orderSection = order?.closest(".bridge-order");
        if (!card || !grid || !orderSection) return;

        if (!document.getElementById("rwCaptainBridgeStyles")) {
            const style = document.createElement("style");
            style.id = "rwCaptainBridgeStyles";
            style.textContent = `
#dashboardPage .bridge-card.rw-bridge-console{box-sizing:border-box!important;min-width:0!important;padding:clamp(13px,2vw,24px)!important;background:linear-gradient(150deg,#0d2031,#0b1a2a)!important;border:1px solid #29465a!important;border-radius:18px!important}
#dashboardPage .rw-bridge-console>.label{display:flex!important;align-items:center!important;gap:9px!important;font-size:17px!important;font-weight:700!important;text-transform:none!important;letter-spacing:0!important;color:#eafaff!important;line-height:1.25!important;margin:0 0 12px!important;padding:0 0 12px!important;border-bottom:1px solid #29465a}
#dashboardPage .rw-bridge-console .bridge-grid{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:0!important;align-items:start!important;max-width:780px;margin:0 auto!important}
#dashboardPage .rw-bridge-console .bridge-section{min-height:0!important;height:auto!important;min-width:0!important;width:100%!important;box-sizing:border-box!important;flex:none!important;display:flex!important;flex-direction:column!important;justify-content:flex-start!important}
#dashboardPage .rw-bridge-console .bridge-note{order:0;padding:0!important;background:none!important;border:0!important;border-radius:0!important;box-shadow:none!important}
#dashboardPage .rw-bridge-console .bridge-title{font-size:14px!important;font-weight:700!important;letter-spacing:0!important;text-transform:none!important;color:#a8c0d1!important;line-height:1.25!important;margin:0 0 10px!important}
#dashboardPage .rw-bridge-console #bridgeCaptainNote{position:relative;display:flex!important;flex-direction:column!important;gap:0!important;margin:0!important;padding:9px 11px!important;background:#0d2333!important;border:1px solid #2d465a!important;border-radius:12px!important;min-width:0!important;line-height:1.45!important;white-space:normal!important;overflow:hidden}
#dashboardPage .rw-bridge-console #bridgeCaptainNote.rw-briefing-ready:before{content:"";position:absolute;z-index:0;left:27px;top:35px;bottom:43px;width:1px;background:#456579;pointer-events:none}
#dashboardPage .rw-bridge-console .rw-brief-row{position:relative;display:grid;grid-template-columns:32px minmax(0,1fr);column-gap:11px;align-items:start;min-width:0;padding:11px 0 13px}
#dashboardPage .rw-bridge-console .rw-brief-row:last-child{padding-bottom:9px}
#dashboardPage .rw-bridge-console .rw-brief-body{display:block;min-width:0;border-bottom:1px solid #223d50;padding:0 0 13px;margin:0 0 -11px}
#dashboardPage .rw-bridge-console .rw-brief-row:last-child .rw-brief-body{border:0;padding-bottom:0;margin:0}
#dashboardPage .rw-bridge-console .rw-brief-icon{position:relative;display:flex;align-items:center;justify-content:center;width:32px;height:32px;box-sizing:border-box;border:1px solid var(--rw-brief-tone);border-radius:50%;background:#0b1c2a;color:var(--rw-brief-tone);flex:none}
#dashboardPage .rw-bridge-console .rw-brief-icon:before{content:"";display:block;width:21px;height:21px;background:currentColor;mask:var(--rw-brief-icon) center/contain no-repeat;-webkit-mask:var(--rw-brief-icon) center/contain no-repeat}
#dashboardPage .rw-bridge-console .rw-brief-row[data-part="river"]{--rw-brief-icon:url("icons/river-health.svg")}
#dashboardPage .rw-bridge-console .rw-brief-row[data-part="boat"]{--rw-brief-icon:url("icons/boat-health.svg")}
#dashboardPage .rw-bridge-console .rw-brief-row[data-part="voyage"]{--rw-brief-icon:url("icons/voyage-health.svg")}
#dashboardPage .rw-bridge-console .rw-brief-meta{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:3px 8px;min-width:0;line-height:1.25;margin:0 0 5px}
#dashboardPage .rw-bridge-console .rw-brief-name{font-size:12px!important;color:var(--rw-brief-tone)!important;font-weight:750;letter-spacing:.3px}
#dashboardPage .rw-bridge-console .rw-brief-state{font-size:10px!important;line-height:1.25;font-weight:500;color:#a0b8ca;text-align:right;overflow-wrap:anywhere}
#dashboardPage .rw-bridge-console .rw-brief-text{display:block;color:#e3f3fc;font-size:14px!important;line-height:1.45!important;overflow-wrap:anywhere;font-weight:500}
#dashboardPage .rw-bridge-console .rw-bridge-link{grid-column:1;order:1;display:block;position:relative;height:24px;width:100%;color:var(--rw-order-tone);pointer-events:none}
#dashboardPage .rw-bridge-console .rw-bridge-link:before{content:"";position:absolute;left:50%;top:1px;height:15px;border-left:1px solid currentColor}
#dashboardPage .rw-bridge-console .rw-bridge-link:after{content:"";position:absolute;top:10px;left:calc(50% - 4px);width:8px;height:8px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(45deg)}
#dashboardPage .rw-bridge-console .bridge-order{order:2;position:relative;overflow:hidden;padding:14px 15px 15px 17px!important;border-radius:12px!important;border:1px solid color-mix(in srgb,var(--rw-order-tone) 55%,#29465a)!important;background:linear-gradient(135deg,color-mix(in srgb,var(--rw-order-tone) 11%,#14232d),#0c1d2c 75%)!important;box-shadow:none!important}
#dashboardPage .rw-bridge-console .bridge-order:before{content:"";position:absolute;left:0;top:12px;bottom:12px;width:3px;background:var(--rw-order-tone);border-radius:2px}
#dashboardPage .rw-bridge-console .bridge-order>.bridge-title{display:flex!important;align-items:baseline!important;justify-content:space-between!important;flex-wrap:wrap;gap:5px 8px;color:#c7d8df!important;margin-bottom:8px!important}
#dashboardPage .rw-bridge-console .rw-order-state{font-size:10px!important;font-weight:700!important;letter-spacing:.2px;color:var(--rw-order-tone)!important;overflow-wrap:anywhere}
#dashboardPage .rw-bridge-console #bridgeOrder{display:block!important;color:var(--rw-order-tone)!important;font-size:clamp(24px,6.2vw,36px)!important;line-height:1.04!important;letter-spacing:-.6px!important;white-space:normal!important;overflow-wrap:anywhere!important;font-weight:800!important;margin:2px 0 12px!important}
#dashboardPage .rw-bridge-console #bridgeOrderRationale{display:block!important;border-top:1px solid color-mix(in srgb,var(--rw-order-tone) 40%,#29465a);padding:10px 0 0!important;margin:0!important;color:#e3f3fc!important;font-size:14px!important;line-height:1.5!important;white-space:normal!important;overflow-wrap:anywhere}
#dashboardPage .rw-bridge-console #bridgeOrderRationale .bridge-bullet{display:block;padding:0!important;margin:0!important;color:inherit!important;font-size:inherit!important;line-height:inherit!important}
#dashboardPage .rw-bridge-console #bridgeOrderRationale .bridge-bullet:before{content:none!important}
@media(max-width:370px){#dashboardPage .rw-bridge-console #bridgeCaptainNote{padding:8px 9px!important}#dashboardPage .rw-bridge-console #bridgeCaptainNote.rw-briefing-ready:before{left:25px}#dashboardPage .rw-bridge-console .rw-brief-row{column-gap:8px}#dashboardPage .rw-bridge-console .rw-brief-text{font-size:13px!important}}
/* A short briefing signal, with a quiet interval between passes. */
#dashboardPage .rw-bridge-console #bridgeCaptainNote.rw-briefing-ready:before{content:none!important}
#dashboardPage .rw-bridge-console .rw-brief-track{position:absolute!important;z-index:0;display:block!important;left:var(--rw-signal-x,27px);top:var(--rw-signal-start,35px);width:1px!important;height:var(--rw-signal-span,0px);transform:translateX(-50%);background:#456579;pointer-events:none}
#dashboardPage .rw-bridge-console .rw-brief-track>.rw-brief-signal,#dashboardPage .rw-bridge-console .rw-bridge-link-signal{display:block!important;position:absolute!important;z-index:3;left:50%;top:0;width:7px!important;height:7px!important;box-sizing:border-box!important;margin:0!important;padding:0!important;border:0!important;border-radius:50%;background:none;transform:translate(-50%,-50%);opacity:0;pointer-events:none}
#dashboardPage .rw-bridge-console .rw-brief-signal:before,#dashboardPage .rw-bridge-console .rw-bridge-link-signal:before{content:"";position:absolute;inset:1px;border-radius:50%;background:#dffeff;box-shadow:0 0 4px #eaffff,0 0 8px #69dfff;opacity:.9}
#dashboardPage .rw-bridge-console .rw-brief-signal:after,#dashboardPage .rw-bridge-console .rw-bridge-link-signal:after{content:"";position:absolute;inset:-3px;border:1px solid #8ce8ff;border-radius:50%;opacity:0}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-brief-signal:before,#dashboardPage .rw-bridge-console.rw-bridge-live .rw-bridge-link-signal:before{animation:rwBridgeBlipCore .7s ease-in-out infinite}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-brief-signal:after,#dashboardPage .rw-bridge-console.rw-bridge-live .rw-bridge-link-signal:after{animation:rwBridgeBlipHalo .7s ease-out infinite}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-brief-signal{animation:rwBridgeTravel 7s linear infinite}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-brief-icon{animation:rwBridgeReceive 7s ease-in-out var(--rw-brief-delay,0ms) infinite}
#dashboardPage .rw-bridge-console .rw-bridge-link:before{left:50%;transform:translateX(-50%);width:1px;border-left:0;background:currentColor}
#dashboardPage .rw-bridge-console .rw-bridge-link:after{left:50%;transform:translateX(-50%) rotate(45deg)}
#dashboardPage .rw-bridge-console .rw-bridge-link-signal{top:1px;color:var(--rw-order-tone)}
#dashboardPage .rw-bridge-console .rw-bridge-link-signal:before{box-shadow:0 0 4px #eaffff,0 0 9px currentColor}
#dashboardPage .rw-bridge-console .rw-bridge-link-signal:after{border-color:currentColor}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-bridge-link-signal{animation:rwBridgeLinkTravel 7s linear 1820ms infinite}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-bridge-link{animation:rwBridgeArrow 7s ease-in-out 1820ms infinite}
#dashboardPage .rw-bridge-console .bridge-order{overflow:visible!important}
#dashboardPage .rw-bridge-console .bridge-order:after{content:"";position:absolute;inset:0;border:2px solid var(--rw-order-tone);border-radius:inherit;box-shadow:0 0 7px color-mix(in srgb,var(--rw-order-tone) 70%,transparent),0 0 17px color-mix(in srgb,var(--rw-order-tone) 34%,transparent),inset 0 0 17px color-mix(in srgb,var(--rw-order-tone) 40%,transparent);opacity:0;pointer-events:none}
#dashboardPage .rw-bridge-console.rw-bridge-live .bridge-order:after{animation:rwBridgeCommand 7s ease-in-out 2380ms infinite}
#dashboardPage .rw-bridge-console .rw-brief-row[data-brief-warning="true"] .rw-brief-icon:after{content:"";position:absolute;inset:-3px;border:1px solid currentColor;border-radius:50%;opacity:0;pointer-events:none}
#dashboardPage .rw-bridge-console.rw-bridge-live .rw-brief-row[data-brief-warning="true"] .rw-brief-icon:after{animation:rwBridgeWarning 3.6s ease-in-out infinite}
#dashboardPage .rw-bridge-console.rw-bridge-live[data-order-warning="true"] .bridge-order:before{animation:rwBridgeWarning 3.6s ease-in-out infinite}
@keyframes rwBridgeTravel{0%{opacity:0;transform:translate(-50%,-50%)}2%{opacity:1}26%{opacity:.9;transform:translate(-50%,calc(var(--rw-signal-span,0px) - 50%))}30%,100%{opacity:0;transform:translate(-50%,calc(var(--rw-signal-span,0px) - 50%))}}
@keyframes rwBridgeReceive{0%,100%{box-shadow:none}3%{box-shadow:0 0 8px color-mix(in srgb,var(--rw-brief-tone) 60%,transparent),inset 0 0 7px color-mix(in srgb,var(--rw-brief-tone) 25%,transparent)}9%,99%{box-shadow:none}}
@keyframes rwBridgeLinkTravel{0%{opacity:0;transform:translate(-50%,-50%)}1%{opacity:1}8%{opacity:1;transform:translate(-50%,calc(21px - 50%))}10%,100%{opacity:0;transform:translate(-50%,calc(21px - 50%))}}
@keyframes rwBridgeArrow{0%,100%{filter:none}2%,8%{filter:drop-shadow(0 0 5px currentColor);opacity:1}13%,99%{filter:none}}
@keyframes rwBridgeCommand{0%,100%{opacity:0}4%,26%{opacity:.95}40%,99%{opacity:0}}
@keyframes rwBridgeWarning{0%,100%{opacity:.25}50%{opacity:.85}}
@keyframes rwBridgeBlipCore{0%,100%{opacity:.40;transform:scale(.82)}45%{opacity:1;transform:scale(1.10)}}
@keyframes rwBridgeBlipHalo{0%{opacity:.48;transform:scale(.65)}75%,100%{opacity:0;transform:scale(1.2)}}
@media(prefers-reduced-motion:reduce){#dashboardPage .rw-bridge-console .rw-brief-signal:before,#dashboardPage .rw-bridge-console .rw-bridge-link-signal:before{box-shadow:0 0 4px #69dfff}#dashboardPage .rw-bridge-console .bridge-order:after{box-shadow:0 0 10px color-mix(in srgb,var(--rw-order-tone) 46%,transparent),inset 0 0 14px color-mix(in srgb,var(--rw-order-tone) 32%,transparent)}}
`;
            document.head.append(style);
        }
        card.classList.add("rw-bridge-console");

        const calc = riverwatch.calc || {};
        const parts = [
            ["river", "RIVER", getRiverStatus(calc.riverHealth), calc.riverHealth],
            ["boat", "BOAT", getBoatStatus(calc.boatHealth), calc.boatHealth],
            ["voyage", "VOYAGE", formatPhaseLabel(calc.voyagePhase), calc.voyageHealth]
        ];
        const lines = Array.from(note.querySelectorAll(".bridge-bullet"), el => el.textContent);
        // buildCaptainNote always produces River, Boat, Voyage, in this order.
        // If an older/custom note differs, leave the original wording and layout intact.
        note.classList.toggle("rw-briefing-ready", lines.length === parts.length);
        if (lines.length === parts.length) {
            const rows = parts.map(([key, label, state, score], index) => {
                const row = document.createElement("span");
                row.className = "rw-brief-row";
                row.dataset.part = key;
                const rank=Number.isFinite(score)?HEALTH_STATUS_TABLES[key].findIndex(item=>score>=item.min):-1;
                row.dataset.briefWarning=String(rank>=3);
                row.style.setProperty("--rw-brief-tone", healthConsoleCardTone(key, score));
                const icon = document.createElement("span");
                icon.className = "rw-brief-icon";
                icon.setAttribute("aria-hidden", "true");
                const body = document.createElement("span");
                body.className = "rw-brief-body";
                const meta = document.createElement("span");
                meta.className = "rw-brief-meta";
                const name = document.createElement("span");
                name.className = "rw-brief-name";
                name.textContent = label;
                const status = document.createElement("span");
                status.className = "rw-brief-state";
                status.textContent = String(state || "-");
                const quote = document.createElement("span");
                quote.className = "rw-brief-text";
                quote.textContent = lines[index];
                meta.append(name, status);
                body.append(meta, quote);
                row.append(icon, body);
                return row;
            });
            const track=document.createElement("span");
            track.className="rw-brief-track";
            track.setAttribute("aria-hidden","true");
            const signal=document.createElement("span");
            signal.className="rw-brief-signal";
            track.append(signal);
            note.replaceChildren(track,...rows);
        }

        const tones = {
            "semantic-good": "#54eabf",
            "semantic-watch": "#ffc57d",
            "semantic-action": "#ffad75",
            "semantic-critical": "#ff7888",
            "semantic-unknown": "#92a5b7"
        };
        const orderSemantic=getOrderSemanticClass(calc.recommendedAction);
        grid.style.setProperty("--rw-order-tone", tones[orderSemantic] || tones["semantic-unknown"]);
        card.dataset.orderWarning=String(orderSemantic==="semantic-critical"||orderSemantic==="semantic-action");
        let connector = grid.querySelector(".rw-bridge-link");
        if (!connector) {
            connector = document.createElement("span");
            connector.className = "rw-bridge-link";
            connector.setAttribute("aria-hidden", "true");
            orderSection.before(connector);
        }
        if(!connector.querySelector(".rw-bridge-link-signal")){
            const linkSignal=document.createElement("span");
            linkSignal.className="rw-bridge-link-signal";
            linkSignal.setAttribute("aria-hidden","true");
            connector.append(linkSignal);
        }
        const title = orderSection.querySelector(".bridge-title");
        if (title) {
            let state = title.querySelector(".rw-order-state");
            if (!state) {
                state = document.createElement("span");
                state.className = "rw-order-state";
                title.append(state);
            }
            state.textContent = String(calc.status || "-");
        }
        setupCaptainBridgeSignal(card,note);
    }

    // Measure actual icon centers so variable note lengths and mobile wrapping
    // do not put the moving signal out of alignment with the briefing rows.
    function setupCaptainBridgeSignal(card,note) {
        function measure(){
            const icons=[...note.querySelectorAll(".rw-brief-icon")];
            if(icons.length!==3||!note.getBoundingClientRect().height)return false;
            const nr=note.getBoundingClientRect();
            const centers=icons.map(icon=>{const r=icon.getBoundingClientRect();return r.top+r.height/2-nr.top-note.clientTop});
            const r=icons[0].getBoundingClientRect(),start=centers[0],span=centers[2]-start;
            if(span<=0)return false;
            note.style.setProperty("--rw-signal-x",(r.left+r.width/2-nr.left-note.clientLeft)+"px");
            note.style.setProperty("--rw-signal-start",start+"px");
            note.style.setProperty("--rw-signal-span",span+"px");
            icons.forEach((icon,i)=>icon.style.setProperty("--rw-brief-delay",Math.round(1820*(centers[i]-start)/span)+"ms"));
            return true;
        }
        if(!card.rwBridgeSync){
            card.rwBridgeSync=()=>{
                const rect=card.getBoundingClientRect();
                const visible=!document.hidden&&rect.width>0&&rect.height>0&&rect.bottom>0&&rect.top<window.innerHeight&&rect.right>0&&rect.left<window.innerWidth;
                card.classList.toggle("rw-bridge-live",visible&&measure());
            };
            if(typeof IntersectionObserver!=="undefined"){
                card.rwBridgeObserver=new IntersectionObserver(card.rwBridgeSync,{threshold:0});
                card.rwBridgeObserver.observe(card);
            }else window.addEventListener("scroll",card.rwBridgeSync,{passive:true,capture:true});
            if(typeof ResizeObserver!=="undefined"){
                card.rwBridgeResize=new ResizeObserver(card.rwBridgeSync);
                card.rwBridgeResize.observe(note);
            }
            window.addEventListener("resize",card.rwBridgeSync,{passive:true});
            document.addEventListener("visibilitychange",card.rwBridgeSync);
        }
        // The note is rebuilt on data refresh; restart a coherent signal pass.
        card.classList.remove("rw-bridge-live");
        void card.offsetWidth;
        card.rwBridgeSync();
    }

    function getOrderSemanticClass(action) {
        const value = String(action || "").toUpperCase();
        if (!value || value === "-" || value.includes("N/A")) return "semantic-unknown";
        if (value.includes("INCREASE EFFORT") || value.includes("RECOVER")) return "semantic-critical";
        if (value.includes("REBALANCE") || value.includes("RECALCULATE")) return "semantic-action";
        if (value.includes("REVIEW") || value.includes("WATCH")) return "semantic-watch";
        return "semantic-good";
    }

    function getHealthSemanticClass(score) {
        const value = Number(score);
        if (!Number.isFinite(value)) return "semantic-unknown";
        if (value >= 75) return "semantic-good";
        if (value >= 60) return "semantic-watch";
        if (value >= 40) return "semantic-action";
        return "semantic-critical";
    }

    function applyHealthSemanticClass(id, score) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove("semantic-good", "semantic-watch", "semantic-action", "semantic-critical", "semantic-unknown");
        el.classList.add(getHealthSemanticClass(score));
    }

    function formatBridgeNote(text) {
        return String(text || "-")
            .split(/\n+/)
            .map(line => line.trim())
            .filter(Boolean)
            .map(line => `<span class="bridge-bullet">${line}</span>`)
            .join("");
    }

    function formatPhaseLabel(value) {
        return String(value || "-").replace(/_/g, " ");
    }

    function buildOrderRationale() {
        // Assessment -> Action. Follow the actual Order, not the Phase alone.
        const order = String(riverwatch.calc.recommendedAction || "").trim().toUpperCase();
        const river = riverwatch.calc.riverHealth;
        const boat = riverwatch.calc.boatHealth;

        if (order === "PRESERVE COURSE") {
            return "We've made Open Sea. Don't get clever now.";
        }
        if (order === "RECALCULATE COURSE") {
            return "We missed the mark. Time to chart another course.";
        }
        if (order === "CONTINUE BUILDING") {
            return Number.isFinite(boat) && boat < 70
                ? "She's not ready to sail yet, and she's already leaning. Keep building."
                : "She's not ready to sail yet. Keep building.";
        }
        if (order === "INCREASE EFFORT") {
            return "We're falling behind. Put some weight behind it.";
        }
        if (order === "REBALANCE") {
            return "She's leaning too far. Bring her back in line.";
        }
        if (order === "REVIEW") {
            return Number.isFinite(river) && river < 70
                ? "Something's shifting out there. Check the waters before touching the helm."
                : "Something doesn't add up. Check the waters before touching the helm.";
        }
        if (order === "HOLD COURSE") {
            return "Open Sea is getting closer. Stay on course.";
        }
        if (order === "NO ACTION") {
            return "Everything's behaving itself. Best not to interfere.";
        }

        return "No orders yet. The sea can wait.";
    }

    function renderAction() {
        // Deprecated in CAB-005. Kept for compatibility with older HTML builds.
        setText("actionValue", riverwatch.calc.recommendedAction);
        setText("actionReason", riverwatch.calc.actionReason);
        setText("captainNote", riverwatch.calc.captainNote);
    }

    function renderLogbook() {
        // Deprecated in CAB-005. Latest Snapshot now lives inside Captain's Bridge.
        const list = document.getElementById("logbookList");
        if (!list) return;

        list.innerHTML = "";
        (riverwatch.calc.logbook || []).forEach(entry => {
            const div = document.createElement("div");
            div.className = "log-entry";
            div.innerHTML = `
                <div class="log-entry-top">
                    <span class="log-entry-date">${entry.date}</span>
                    <span class="log-entry-status">${entry.status}</span>
                </div>
                <div class="log-entry-body">
                    Phase : ${entry.phase}<br>
                    River ${entry.river} · Boat ${entry.boat} · Voyage ${entry.voyage}<br>
                    Action : ${entry.action}<br>
                    ${entry.note}
                </div>
            `;
            list.appendChild(div);
        });
    }

    function buildLatestSnapshot() {
        return [{
            date: nowDateString(),
            phase: riverwatch.calc.voyagePhase || "-",
            river: riverwatch.calc.riverHealth,
            boat: riverwatch.calc.boatHealth,
            voyage: riverwatch.calc.voyageHealth,
            action: riverwatch.calc.recommendedAction,
            status: riverwatch.calc.status,
            note: buildOrderRationale()
        }];
    }

    function nowDateString() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, "0");
        const d = String(now.getDate()).padStart(2, "0");
        return `${y}.${m}.${d}`;
    }

    function calculateDaysSinceAction() {
        const dateText = (riverwatch.manualConfig || {}).lastActionDate || riverwatch.calc.lastRebalance;
        if (!dateText || typeof dateText !== "string") return 0;

        const parts = dateText.split(".").map(Number);
        if (parts.length < 3 || parts.some(Number.isNaN)) return 0;

        const rebalance = new Date(parts[0], parts[1] - 1, parts[2]);
        const today = new Date();
        const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const diffMs = todayStart - rebalance;

        return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }

    function getEnvironmentLabel(score) {
        if (!Number.isFinite(score)) return "DATA N/A";
        const value = score;
        if (value >= 80) return "HIGHLY FAVORABLE";
        if (value >= 65) return "FAVORABLE";
        if (value >= 50) return "SLIGHTLY FAVORABLE";
        if (value >= 35) return "NEUTRAL";
        if (value >= 35) return "SLIGHTLY UNFAVORABLE";
        if (value >= 20) return "UNFAVORABLE";
        return "HIGHLY UNFAVORABLE";
    }


    function getRiverBiasLabel(growth, defensive) {
        const g = Number(growth ?? 50);
        const d = Number(defensive ?? 50);
        const diff = g - d;

        if (diff >= 25) return "STRONG GROWTH BIAS";
        if (diff >= 15) return "GROWTH BIAS";
        if (diff >= 5) return "SLIGHT GROWTH BIAS";
        if (diff <= -25) return "STRONG DEFENSIVE BIAS";
        if (diff <= -15) return "DEFENSIVE BIAS";
        if (diff <= -5) return "SLIGHT DEFENSIVE BIAS";
        return "BALANCED";
    }

    function getAlignmentLabel(score) {
        const value = Number(score ?? 0);
        if (value >= 95) return "ON TARGET";
        if (value >= 85) return "NEAR TARGET";
        if (value >= 70) return "OFF TARGET";
        return "OUT OF BALANCE";
    }

    function getSuitabilityLabel(score) {
        if (!Number.isFinite(Number(score))) return "PENDING";
        const value = Number(score);
        if (value >= 100) return "WITHIN RANGE";
        if (value >= 90) return "REDUCED MARGIN";
        return "OUTSIDE RANGE";
    }

    function getIntegrityLabel(score) {
        const value = Number(score ?? 0);
        if (value >= 90) return "ROBUST";
        if (value >= 80) return "SOUND DESIGN";
        if (value >= 70) return "ACCEPTABLE";
        if (value >= 60) return "FRAGILE";
        return "UNSTABLE";
    }

    function getDisciplineLabel(score) {
        const value = Number(score ?? 0);
        if (value >= 95) return "DISCIPLINED";
        if (value >= 80) return "CONSISTENT";
        if (value >= 60) return "INCONSISTENT";
        return "ERRATIC";
    }

    function getVoyageDriftLabel(drift) {
        const value = Number(drift ?? 0);
        if (value > 20) return "COMFORTABLE MARGIN";
        if (value >= 10) return "ON TRACK";
        if (value >= 0) return "NARROW MARGIN";
        if (value >= -10) return "SLIGHTLY BEHIND";
        if (value >= -20) return "BEHIND SCHEDULE";
        return "SIGNIFICANT GAP";
    }



    function getTrimBadgeLabel(label) {
        const text = String(label || "").trim().toUpperCase();
        if (text === "SAT" || text === "SATISFIED" || text === "WITHIN CAP") return "SAT ✓";
        if (text === "BUILD" || text === "BUILDING") return "BUILD ▲";
        if (text === "REBALANCE" || text === "DILUTING" || text === "OVER CAP") return "REBALANCE !";
        return text || "-";
    }

    function formatTrimTicker(ticker) {
        const text = String(ticker || "").toUpperCase();
        if (text === "INDIVIDUAL") return "INDIVIDUAL";
        return formatTicker(text);
    }

    function formatHoldingQuantity(value) {
        const quantity = Number(value ?? 0);
        if (!Number.isFinite(quantity)) return "0.0";

        return quantity.toLocaleString("en-US", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
        });
    }

    function formatKRWFull(value, signed = false) {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return "-";

        const rounded = Math.round(amount);
        const sign = signed && rounded > 0 ? "+" : "";
        return `${sign}${rounded.toLocaleString("ko-KR")}`;
    }

    function formatKRWThousands(value, signed = false) {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return "-";

        const roundedThousands = Math.round(amount / 1000);
        const sign = signed && roundedThousands > 0 ? "+" : "";
        return `${sign}${roundedThousands.toLocaleString("ko-KR")}`;
    }

    function formatSignedPercent1(value) {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return "-";
        const sign = amount > 0 ? "+" : "";
        return `${sign}${amount.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    }

    function getPnLToneClass(value) {
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount === 0) return "is-neutral";
        return amount > 0 ? "is-profit" : "is-loss";
    }

    // Live fuel instrument only: separate from the closed-month Health Matrix assessment.
    function calculateEngineFuelState(referenceDate = new Date(), entries = riverwatch.logbook || riverwatch.openSeaLogbook || [], plannedValue = riverwatch.manualConfig?.monthlyContributionKRW) {
        const dayMs = 86400000;
        const today = Date.UTC(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
        // Logs contain dates only: treat regular refuel as local midnight and consume in 10-minute steps.
        const minuteOfDay = referenceDate.getHours() * 60 + referenceDate.getMinutes();
        const fuelTime = today + Math.floor(minuteOfDay / 10) * 600000;
        const dayKey = d => new Date(d).toISOString().slice(0, 10);
        const planned = toFiniteNumber(plannedValue);
        const rows = (entries || []).map((row, index) => {
            const key = getLogbookDateKey(row.date);
            const raw = row.principalKRW;
            const principal = raw == null || String(raw).trim() === "" ? null : toFiniteNumber(raw);
            return { key, index, principal, type: String(row.refuelType || "").trim().toUpperCase() };
        }).filter(row => row.key && row.key <= dayKey(today))
            .sort((a, b) => a.key.localeCompare(b.key) || a.index - b.index);
        let previous = null, regularDate = null, regular = null, extras = 0;
        for (const row of rows) {
            const valid = Number.isFinite(row.principal) && row.principal >= 0;
            const delta = valid && previous !== null ? row.principal - previous : null;
            if (row.type === "REFUEL" && (delta === null || delta > 0)) {
                if (regularDate !== row.key) {
                    regularDate = row.key;
                    regular = delta;
                    extras = 0;
                } else if (regular !== null && delta !== null) regular += delta;
                else regular = null;
            } else if (row.type === "EXTRA_REFUEL" && regularDate) {
                // Each logged extra event is one segment regardless of its amount.
                extras++;
            }
            previous = valid ? row.principal : null;
        }
        const unknown = { remaining: null, extras, status: "unknown", regularDate, nextDate: null };
        if (!regularDate || !(planned > 0) || !(regular > 0)) return unknown;
        const start = Date.parse(regularDate + "T00:00:00Z");
        if (!Number.isFinite(start)) return unknown;
        const d = new Date(start);
        // The regular monthly refuel is due on the 25th of the following month.
        const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 25);
        const days = Math.max(1, (end - start) / dayMs);
        const elapsed = Math.max(0, (fuelTime - start) / dayMs);
        const initial = Math.max(2, Math.min(100, regular / planned * 100));
        const remaining = Math.max(2, initial - (initial - 2) * Math.min(1, elapsed / days));
        const status = remaining <= 15 ? "warning" : remaining <= 30 ? "caution" : "normal";
        return { remaining, extras, status, regularDate, nextDate: dayKey(end),
            planned, regular, daysLeft: Math.max(0, (end - fuelTime) / dayMs) };
    }

    // Fuel visual scale is independent of Engine Power or any financial assessment.
    function drawEngineFuel(c, fuel, phase = 0, drum = null, now = 0) {
        const left = 310, right = 342, top = 65, bottom = 216;
        const value = fuel.remaining;
        const count = Math.max(0, Math.floor(fuel.extras || 0));
        const units = Math.max(130, 100 + 5 * count);
        const step = (bottom - top) / units;
        const fill = value === null ? 0 : value;
        const tone = fuel.status === "warning" ? "#ff596b" : fuel.status === "caution" ? "#ffc164" : "#54eabf";
        const warning = fuel.status === "warning";
        const pulse = warning ? 0.42 + 0.58 * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2 / 1.25)) : 1;
        function text(s, x, y, size, color, align = "center", weight = 600) {
            c.font = weight + " " + size + 'px "DejaVu Sans",sans-serif';
            c.fillStyle = color; c.textAlign = align;
            c.fillText(s, x, y);
        }
        c.save();
        c.shadowBlur = 0;
        text(typeof rwTranslate === "function" ? rwTranslate("FUEL") : "FUEL", 326, 54, 12, "#d6e6ef");
        c.fillStyle = "#102b39";
        c.fillRect(left, top, right - left, bottom - top);
        c.strokeStyle = "#496775"; c.lineWidth = 1;
        c.strokeRect(left, top, right - left, bottom - top);
        if (warning) {
            // The frame and regular fuel pulse with the pump lamp, not the extra segments or scale.
            c.save();
            c.globalAlpha = 0.70 * pulse;
            c.strokeStyle = tone;
            c.shadowColor = tone; c.shadowBlur = 5 * pulse;
            c.strokeRect(left, top, right - left, bottom - top);
            c.restore();
        }
        // Low-fuel bands are faint, fixed to the same percentage scale as the regular fuel.
        c.fillStyle = "#ffc16416";
        c.fillRect(left + 1, bottom - 30 * step, right - left - 2, 15 * step);
        c.fillStyle = "#ff596b22";
        c.fillRect(left + 1, bottom - 15 * step, right - left - 2, 15 * step);
        const fillHeight = fill * step;
        if (value !== null) {
            const g = c.createLinearGradient(0, bottom, 0, bottom - Math.max(1, fillHeight));
            g.addColorStop(0, tone + "77"); g.addColorStop(1, tone);
            c.save();
            c.globalAlpha = pulse;
            c.fillStyle = g;
            c.fillRect(left + 3, bottom - fillHeight, right - left - 6, fillHeight);
            c.restore();
        }
        for (const [threshold, color] of [[30, "#ffc16470"], [15, "#ff596b80"]]) {
            const y = bottom - threshold * step;
            c.beginPath();
            c.moveTo(left + 1, y); c.lineTo(right - 1, y);
            c.strokeStyle = color; c.lineWidth = .8; c.stroke();
        }
        for (let i = 0; i < count; i++) {
            const segment = 5 * step;
            const gap = Math.min(1.8, segment * 0.26);
            c.fillStyle = "#c49bff";
            c.fillRect(left + 3, bottom - fillHeight - (i + 1) * segment + gap / 2, right - left - 6, segment - gap);
        }
        for (const tick of [0, 25, 50, 75, 100]) {
            const y = bottom - tick * step;
            c.beginPath(); c.moveTo(right, y); c.lineTo(right + 5, y);
            c.strokeStyle = "#648697"; c.lineWidth = .8; c.stroke();
            text(String(tick), right + 8, y + 3.2, 9.5, "#8ca8bf", "left", 500);
        }
        // Center the complete visible number + percent glyphs on the actual tank center.
        const fuelCenter = (left + right) / 2;
        const readout = drum || rwMakeDrumState(value,1,now);
        rwDrawNumberDrum(c,fuelCenter,231,readout,1,value===null?"#8ca8bf":tone,9.8,17,12,8.5,now);
        // Automotive fuel-pump indicator below the percentage; dark when normal.
        const active = fuel.status === "warning" || fuel.status === "caution";
        c.translate(fuelCenter - 12.5, 259);
        c.globalAlpha = active ? pulse : 0.65;
        c.strokeStyle = active ? tone : "#34505e";
        c.lineWidth = 1.8; c.lineCap = "round"; c.lineJoin = "round";
        c.shadowColor = active ? tone : "transparent"; c.shadowBlur = active ? 7 * pulse : 0;
        c.strokeRect(1, 0, 13, 20);
        c.strokeRect(4, 3, 7, 6);
        c.beginPath(); c.moveTo(0, 21); c.lineTo(16, 21);
        c.moveTo(14, 12); c.lineTo(17, 12); c.quadraticCurveTo(19, 12, 19, 15);
        c.lineTo(19, 18); c.quadraticCurveTo(19, 22, 22, 21);
        c.quadraticCurveTo(24, 21, 24, 17); c.lineTo(24, 7); c.lineTo(20, 3);
        c.moveTo(22, 5); c.lineTo(22, 10); c.lineTo(24, 10); c.stroke();
        c.restore();
    }

    // Common recessed readout: dark inner cavity, subtle bevel and glass highlight.
    function drawEngineDisplayWindow(c, x, y, w, h, tone, glow = .3) {
        const rounded=(xx,yy,ww,hh,r)=>{c.beginPath();c.roundRect(xx,yy,ww,hh,r);};
        c.save();
        c.shadowColor="#000b";c.shadowBlur=3;c.shadowOffsetY=1;
        rounded(x,y,w,h,4);c.fillStyle="#030b14";c.fill();
        c.shadowBlur=0;c.shadowOffsetY=0;
        const bevel=c.createLinearGradient(0,y,0,y+h);
        bevel.addColorStop(0,"#020911");bevel.addColorStop(.5,"#203746");bevel.addColorStop(1,"#587d8c");
        c.lineWidth=1;c.strokeStyle=bevel;c.stroke();
        const glass=c.createLinearGradient(0,y+2,0,y+h-2);
        glass.addColorStop(0,"#06111d");glass.addColorStop(.32,"#0b2030");glass.addColorStop(1,"#081925");
        rounded(x+2,y+2,w-4,h-4,2.5);c.fillStyle=glass;c.fill();
        c.strokeStyle=tone;c.globalAlpha=.14*glow;c.lineWidth=.8;c.stroke();
        c.globalAlpha=.12;
        const reflect=c.createLinearGradient(x,y,x+w,y+h);
        reflect.addColorStop(0,"#a3d9ed45");reflect.addColorStop(.58,"#a3d9ed00");reflect.addColorStop(1,"#a3d9ed00");
        c.fillStyle=reflect;c.fill();c.restore();
    }

    // Number drums are presentation-only: three fixed integer positions, static decimal and unit.
    function rwDrumText(value,decimals){
        if(!Number.isFinite(value))return " ".repeat(2)+"-"+ "."+"-".repeat(decimals);
        return value.toFixed(decimals).padStart(4+decimals," ");
    }
    function rwMakeDrumState(value,decimals,now){
        const text=rwDrumText(value,decimals);
        return {from:text,to:text,value,start:now,dir:1};
    }
    function rwSetDrumValue(state,value,decimals,now){
        const next=rwDrumText(value,decimals);
        if(next===state.to){state.value=value;return false;}
        const old=state.value;
        state.from=state.to;state.to=next;state.value=value;
        state.start=now;state.dir=Number.isFinite(old)&&Number.isFinite(value)&&value<old?-1:1;
        // Missing values and values with a different number of positions snap, rather than inventing intermediate digits.
        if(!Number.isFinite(old)||!Number.isFinite(value)||state.from.length!==next.length)state.from=next;
        return true;
    }
    // Cosmetic power readout samples 40% of the existing needle displacement every 2s.
    // Ignore the startup needle sweep; never use the sampled value for calculations or history.
    function rwSamplePowerDrum(drums,ratio,needle,now,ready){
        if(!ready||now-drums.sampleAt<2000)return false;
        drums.sampleAt=now;
        return rwSetDrumValue(drums.power,ratio+(needle-ratio)*.4,2,now);
    }
    const RW_DRUM_ROLL_MS=500;
    // Each column advances across its own cyclic 0–9 strip, in the overall value direction.
    // A blank leading position enters/leaves in one step; unchanged columns stay fixed.
    function rwDrumFrame(previous,next,dir,ease){
        if(previous===next||ease>=1)return {current:next,following:next,fraction:0};
        if(!/^\d$/.test(previous)||!/^\d$/.test(next))return {current:previous,following:next,fraction:ease};
        const start=Number(previous),end=Number(next);
        const steps=((end-start)*dir+10)%10;
        const progress=steps*ease,whole=Math.floor(progress);
        const digit=i=>String((start+dir*i+20)%10);
        return {current:digit(whole),following:digit(whole+1),fraction:progress-whole};
    }
    function rwDrawNumberDrum(c,cx,y,state,decimals,tone,cell,h,font,unitSize,now){
        const pad=3,gap=decimals===2?8:5,unitGap=4;
        const baseCells=3+decimals,width=baseCells*cell+gap+2*pad;
        const chars=state.to,from=state.from;
        // An exceptional fourth integer digit stays readable within the fixed window.
        const n=chars.length-1,cw=cell*baseCells/Math.max(baseCells,n);
        const t=Math.max(0,Math.min(1,(now-state.start)/RW_DRUM_ROLL_MS)),ease=t*t*(3-2*t);
        c.save();c.font='600 '+unitSize+'px "DejaVu Sans",sans-serif';
        const uw=c.measureText("%").width,x=cx-(width+unitGap+uw)/2;
        drawEngineDisplayWindow(c,x,y,width,h,tone,.6);
        c.beginPath();c.roundRect(x+.6,y+.6,width-1.2,h-1.2,3);
        c.strokeStyle=tone+"b0";c.lineWidth=.8;c.stroke();
        // Center the actual ink rather than the font's line box (Rajdhani has asymmetric metrics).
        c.font='700 '+font+'px "RW Rajdhani", "Arial Narrow", sans-serif';
        c.textBaseline="alphabetic";
        const digits=c.measureText("0123456789");
        const ascent=digits.actualBoundingBoxAscent??font*.7,descent=digits.actualBoundingBoxDescent??0;
        const baseline=y+h/2+(ascent-descent)/2;
        let xx=x+pad;
        for(let i=0;i<chars.length;i++){
            const ch=chars[i];
            if(ch==="."){
                c.fillStyle="#cad6df";c.beginPath();c.arc(xx+gap/2,baseline+descent-Math.max(1,font*.075),Math.max(1,font*.075),0,2*Math.PI);c.fill();xx+=gap;continue;
            }
            const g=c.createLinearGradient(0,y+2,0,y+h-2);
            g.addColorStop(0,"#030a12");g.addColorStop(.21,"#122633");g.addColorStop(.48,"#203744");g.addColorStop(.79,"#10202d");g.addColorStop(1,"#030b13");
            c.fillStyle=g;c.fillRect(xx+.5,y+2,cw-1,h-4);
            c.strokeStyle="#344a5699";c.lineWidth=.55;c.beginPath();c.moveTo(xx+cw-.35,y+2);c.lineTo(xx+cw-.35,y+h-2);c.stroke();
            c.save();c.beginPath();c.rect(xx+.7,y+2,Math.max(1,cw-1.4),h-4);c.clip();
            c.fillStyle="#cad6df";c.textAlign="center";c.textBaseline="alphabetic";
            c.font='700 '+font+'px "RW Rajdhani", "Arial Narrow", sans-serif';
            const draw=(digit,dy)=>c.fillText(digit,xx+cw/2,baseline+dy,Math.max(1,cw-1.6));
            const previous=from[i]??ch,travel=h-3;
            const frame=rwDrumFrame(previous,ch,state.dir,ease);
            draw(frame.current,-state.dir*frame.fraction*travel);
            if(frame.fraction>0)draw(frame.following,state.dir*(1-frame.fraction)*travel);
            c.restore();xx+=cw;
        }
        c.font='600 '+unitSize+'px "DejaVu Sans",sans-serif';c.fillStyle="#a5c0ce";c.textAlign="left";c.textBaseline="alphabetic";
        const unit=c.measureText("%");
        const unitBaseline=y+h/2+((unit.actualBoundingBoxAscent??unitSize*.7)-(unit.actualBoundingBoxDescent??0))/2;
        c.fillText("%",x+width+unitGap,unitBaseline);c.restore();
    }

    // Optical scan, not a data signal: a soft 5–12% light band behind instruments.
    // 2.5 seconds bottom-to-top, once per 6 seconds of visible animation time.
    function rwDrawActiveScan(c,x,y,w,h,seconds,tone="#51e0ff"){
        const duration=2.5,period=6;
        const t=((seconds-.7)%period+period)%period;
        if(t>=duration)return;
        const spread=Math.max(6,h*.10);
        const center=y+h+spread-(h+2*spread)*(t/duration);
        const g=c.createLinearGradient(0,center-spread,0,center+spread);
        g.addColorStop(0,tone+"00");
        g.addColorStop(.28,tone+"0d");
        g.addColorStop(.5,tone+"1f");
        g.addColorStop(.72,tone+"0d");
        g.addColorStop(1,tone+"00");
        c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
        c.fillStyle=g;c.fillRect(x,center-spread,w,2*spread);c.restore();
    }

    function drawEngineGauge(cv, ratio, expected, required, review, phase = 0, needleRatio = ratio, fillRatio = ratio, displayRatio = needleRatio, motion = 0, trailRatio = needleRatio, fuel = { remaining: null, extras: 0, status: 'unknown' }, trace = [], drums = null, now = 0) {
        const p = Math.max(0, Math.min(150, fillRatio));
        const needle = Math.max(0, Math.min(150, needleRatio));
        const engineTone = healthConsoleTone(riverwatch.calc.enginePowerScore, [100, 95, 85, 70]);
        const c = cv.getContext("2d"),
            pi = Math.PI,
            X = 200,
            Y = 196,
            cyan = "#57eaff",
            white = "#effaff",
            muted = "#8ca8bf",
            diff = expected - required,
            ok = diff >= 0,
            accent = ok ? "#62f2bc" : "#ffbf78";
        c.setTransform(2, 0, 0, 2, 0, 0);
        function txt(s, x, y, size, color = white, align = "center", weight = 500) {
            c.font = weight + " " + size + 'px "DejaVu Sans",sans-serif';
            c.fillStyle = color;
            c.textAlign = align;
            c.fillText(typeof rwTranslate === "function" ? rwTranslate(s) : s, x, y, y === 208 ? 127 : y >= 317 ? 119 : 380);
        }
        function path(pts, col, w = 1, fill = false) {
            c.beginPath();
            pts.forEach(([x, y]) => c.lineTo(x, y));
            if (fill) {
                c.fillStyle = col;
                c.fill();
            } else {
                c.strokeStyle = col;
                c.lineWidth = w;
                c.stroke();
            }
        }
        const angle = (v) => ((150 + v * 1.6) * pi) / 180;
        function pt(v, r) {
            return [X + Math.cos(angle(v)) * r, Y + Math.sin(angle(v)) * r];
        }
        function arc(a, b, r, col, width) {
            c.beginPath();
            c.arc(X, Y, r, angle(a), angle(b));
            c.lineWidth = width;
            c.strokeStyle = col;
            c.stroke();
        }
        let bg = c.createRadialGradient(200, 162, 24, 200, 175, 240);
        bg.addColorStop(0, "#103043");
        bg.addColorStop(0.65, "#081b2b");
        bg.addColorStop(1, "#051322");
        c.fillStyle = bg;
        c.fillRect(0, 0, 400, 370);
        // Fine subsurface HUD geometry and peripheral falloff, not decorative clutter.
        c.save();
        const amb=c.createRadialGradient(145,140,4,145,140,200);
        amb.addColorStop(0,"#507b9715");amb.addColorStop(0.7,"#2149620a");amb.addColorStop(1,"#02091170");
        c.fillStyle=amb;c.fillRect(0,0,400,370);
        c.strokeStyle="#80b5c507";c.lineWidth=.45;
        for(let x=18;x<385;x+=12){c.beginPath();c.moveTo(x,47);c.lineTo(x,283);c.stroke();}
        for(let y=47;y<284;y+=12){c.beginPath();c.moveTo(18,y);c.lineTo(385,y);c.stroke();}
        c.restore();
        txt("Engine Power", 15, 31, 17, white, "left", 700);
        txt(review ? "REVIEW   " + review : "", 326, 30, 11, muted, "center");
        // Shift and scale only the dial; keep the title and the three CAGR columns unchanged.
        c.save();
        c.translate(-7, 2);
        c.scale(.79, .79);
        // Cylindrical dial well: shaded interior, black recess and machined rim.
        c.save();
        c.beginPath();c.arc(X,Y,145,0,Math.PI*2);
        const well=c.createRadialGradient(X-19,Y-44,18,X,Y,147);
        well.addColorStop(0,"#112d3d");well.addColorStop(.58,"#0b2332cc");well.addColorStop(.81,"#071d2c80");well.addColorStop(1,"#020a1300");
        c.fillStyle=well;c.fill();c.restore();
        c.save();c.shadowColor="#000a";c.shadowBlur=10;c.shadowOffsetY=4;
        arc(0,150,139,"#040b12",11);c.restore();
        const rim=c.createLinearGradient(X-80,Y-145,X+100,Y+100);
        rim.addColorStop(0,"#496a7b");rim.addColorStop(.32,"#23404f");rim.addColorStop(.58,"#0b1d2b");rim.addColorStop(1,"#2e4958");
        arc(0,150,139,rim,7);
        arc(0,150,143,"#65839555",.8);arc(0,150,135.5,"#030b13",2);
        arc(5,68,142,"#8dbfcc58",1.15);arc(78,146,137,"#456c7c88",.8);
        arc(0,150,123,"#010c16",5);arc(0,150,135,"#27404f",1);
        arc(0, 150, 116, "#173443", 9);
        arc(100, 150, 126, "#56ecb483", 2);
        for (let n = 0; n <= 150; n++) {
            let major = n % 25 === 0,
                mid = n % 5 === 0;
            path(
                [pt(n, 134), pt(n, major ? 121 : mid ? 125 : 130)],
                major ? "#bed5de" : mid ? "#648697" : "#385465",
                major ? 1.6 : 0.85,
            );
            if (major)
                txt(String(n), pt(n, 98)[0], pt(n, 98)[1] + 4, 12.1, n === 100 ? "#93ffd0" : "#acc7d6", "center", 600);
        }
        let g = c.createLinearGradient(83, 190, 310, 190);
        g.addColorStop(0, engineTone + "88");
        g.addColorStop(0.45, engineTone);
        g.addColorStop(1, engineTone);
        c.shadowBlur = 15;
        c.shadowColor = engineTone + "77";
        arc(0, p, 116, g, 8);
        // Light travels only within the actual filled arc.
        if (phase && p > 0) {
            const head = (phase * 44) % (p + 22);
            const lo = Math.max(0, head - 22), hi = Math.min(p, head);
            if (hi > lo) {
                arc(lo, hi, 116, engineTone, 8);
                if(hi>Math.max(lo,head-7))arc(Math.max(lo,head-7),hi,116,"#efffff",8);
            }
        }
        c.shadowBlur = 0;
        for (let n = 0; n < 150; n += 1.25) path([pt(n, 111), pt(n, 121)], "#0617249c", 1.25);
        arc(0,150,86,"#020f1b",2.1);
        arc(0,150,84,"#47677870",.8);
        arc(10,67,83.5,"#8bb7c82b",.65);
        path([pt(100, 108), pt(100, 141)], "#8affca", 2);
        path([pt(98.5, 144), pt(101.5, 144), pt(100, 137)], "#8affca", 1, true);
        txt("TARGET", 327, 79, 10.35, "#8affca", "center", 700);
        // A short directional afterimage and a speed-driven glow, in the actual health grade color.
        const previous = Math.max(0, Math.min(150, trailRatio));
        const trail = needle - Math.max(-3, Math.min(3, needle - previous));
        c.save();
        if (motion > 0.02 && Math.abs(needle - trail) > 0.12) {
            c.shadowBlur = 4;
            c.shadowColor = engineTone;
            c.globalAlpha = 0.24 * motion;
            path([pt(trail - 1.1, 110), pt(trail + 1.1, 110), pt(trail, 136)], engineTone, 1, true);
        }
        c.globalAlpha = 1;
        c.shadowBlur = 10 + 15 * motion;
        c.shadowColor = engineTone;
        path([pt(needle - 1.5, 108), pt(needle + 1.5, 108), pt(needle, 138)], engineTone, 1, true);
        c.restore();
        txt("POWER RATIO", X, 165, 11, muted, "center", 600);
        rwDrawNumberDrum(c,X,176,drums?.power||rwMakeDrumState(displayRatio,2,now),2,engineTone,23,40,28,13,now);
        txt(
            ratio >= 100 ? (ratio === 100 ? "ON TARGET" : "ABOVE TARGET") : "BELOW TARGET",
            X,
            234,
            10,
            engineTone,
            "center",
            700,
        );
        c.restore();
        // Recessed fuel mount and narrow, clear glass side reflections.
        c.save();
        c.shadowColor="#0009";c.shadowBlur=5;c.shadowOffsetY=2;
        c.fillStyle="#020c16";c.fillRect(306,61,40,159);
        c.shadowBlur=0;c.shadowOffsetY=0;
        const frame=c.createLinearGradient(305,60,347,219);
        frame.addColorStop(0,"#4a6470");frame.addColorStop(.4,"#1b3544");frame.addColorStop(1,"#07121d");
        c.strokeStyle=frame;c.lineWidth=1.4;c.strokeRect(307,62,38,157);
        c.restore();
        drawEngineFuel(c, fuel, phase, drums?.fuel, now);
        c.save();
        const glass=c.createLinearGradient(310,0,342,0);
        glass.addColorStop(0,"#a5d9e826");glass.addColorStop(.08,"#a5d9e815");glass.addColorStop(.25,"#a5d9e804");glass.addColorStop(.8,"#a5d9e800");glass.addColorStop(.94,"#82b8c721");glass.addColorStop(1,"#00131f44");
        c.fillStyle=glass;c.fillRect(311,66,30,149);c.restore();
        // Twenty-nine prior calendar days plus the current calculated power ratio. Historical gaps remain null.
        const bx=31, bw=238, by=241, bh=36;
        txt("POWER TREND", bx, 236, 9, muted, "left", 700);
        txt("30D", bx+bw, 236, 9, muted, "right", 500);
        c.save();c.shadowColor="#0009";c.shadowBlur=4;c.shadowOffsetY=2;c.fillStyle="#020b13";c.fillRect(bx-2,by-2,bw+4,bh+4);c.restore();
        const bed=c.createLinearGradient(0,by,0,by+bh);bed.addColorStop(0,"#040f1a");bed.addColorStop(.4,"#0b202e");bed.addColorStop(1,"#102939");c.fillStyle=bed;c.fillRect(bx,by,bw,bh);
        c.strokeStyle="#56758480";c.lineWidth=.6;c.strokeRect(bx-1.5,by-1.5,bw+3,bh+3);
        c.strokeStyle="#203d4d";c.strokeRect(bx,by,bw,bh);
        const days=trace.slice(-30);
        const vals=Array(30-days.length).fill(null).concat(days);
        // Fixed scale centered at target, compressing extremes without moving older bars.
        const yy=v=>by+bh*(.5-.44*Math.atan((v-100)/10)*2/Math.PI);
        c.save();c.beginPath();c.rect(bx+1,by+1,bw-2,bh-2);c.clip();
        for(let i=0;i<vals.length;i++){
            const point=vals[i];
            if (!point) continue;
            const gap=1.8,w=(bw-6)/30,x=bx+3+i*w;
            const y=point.placeholder ? by+bh*.54 : yy(point.ratio);
            const g=c.createLinearGradient(0,y,0,by+bh);
            g.addColorStop(0,point.placeholder?"#687986":i===29?"#e2ffff":point.tone);
            g.addColorStop(1,point.placeholder?"#283947":point.tone+"36");
            c.fillStyle=g;c.fillRect(x,y,w-gap,by+bh-y-1);
            c.fillStyle=point.placeholder?"#87939b88":i<29&&!point.confirmed?"#ffffff":"#c5faffb0";c.fillRect(x,y,w-gap,.7);
            c.fillStyle="#00131d55";c.fillRect(x+w-gap-.9,y,.9,by+bh-y-1);
        }
        {
            c.setLineDash([3,3]);c.strokeStyle="#83f5bf95";c.beginPath();c.moveTo(bx,yy(100));c.lineTo(bx+bw,yy(100));c.stroke();
        }
        c.restore();
        path(
            [
                [23, 291],
                [377, 291],
            ],
            "#244151",
        );
        for (let j = 0; j < 3; j++) {
            let x = [75, 202, 327][j];
            if (j)
                path(
                    [
                        [x - 63, 312],
                        [x - 63, 349],
                    ],
                    "#1e394c",
                );
            txt(["Expected CAGR", "Required CAGR", "CAGR Gap"][j], x, 317, 12.65, muted);
            txt(
                [expected.toFixed(3) + "%", required.toFixed(3) + "%", (diff > 0 ? "+" : "") + diff.toFixed(3) + "%p"][
                    j
                ],
                x,
                343,
                17.6,
                [cyan, white, accent][j],
                "center",
                700,
            );
        }
    }
    function createEngineNeedleMotion(random = Math.random) {
        // A single normalized, smooth random trajectory for both display amplitudes.
        let from = 0, to = 0, start = 0, duration = 0;
        const ease = t => t * t * (3 - 2 * t);
        return phase => {
            while (phase >= start + duration) {
                start += duration;
                from = to;
                // Avoid barely perceptible successive targets, without forcing periodic oscillation.
                const lo = Math.max(-1, from - 0.3), hi = Math.min(1, from + 0.3);
                const pick = random() * (lo + 1 + 1 - hi);
                to = pick < lo + 1 ? pick - 1 : hi + pick - (lo + 1);
                duration = 0.8 + random() * 1.7;
            }
            const t = Math.min(1, Math.max(0, (phase - start) / duration));
            const earlier = Math.max(0, t - 0.10 / duration);
            const speed = (to - from) * 6 * t * (1 - t) / duration;
            return {
                offset: from + (to - from) * ease(t),
                trailOffset: from + (to - from) * ease(earlier),
                strength: Math.min(1, Math.abs(speed) / 1.8),
            };
        };
    }

    // Store only the rolling 30 KST dates, ratios and their original status colors.
    const powerCacheKey = "rw.power-trend.v1";
    let powerOwner = null, powerDays = {};
    window.addEventListener("rw-scope-clear", () => { powerOwner = null; powerDays = {}; });

    async function openPowerHistory() {
        const uid = window.RWSecure?.historyCacheOwner?.();
        if (!uid || !globalThis.crypto?.subtle) return;
        try {
            const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("rw.power:" + uid));
            if (uid !== window.RWSecure?.historyCacheOwner?.()) return;
            powerOwner = Array.from(new Uint8Array(digest), v=>v.toString(16).padStart(2,"0")).join("");
        } catch { /* Memory-only when device storage identity is unavailable. */ }
    }

    function getEngineDailyTrace(rows = riverwatch.logbook || riverwatch.openSeaLogbook || [], now = new Date(), liveRatio = null) {
        const end = Math.floor((now.getTime()+9*3600000)/86400000)*86400000;
        const valid = n => Number.isFinite(n) && n >= 0;
        const snapshot = (ratio, confirmed) => ({
            ratio, confirmed, tone:healthConsoleTone(scoreEnginePower(ratio), [100,95,85,70])
        });
        let previous = powerDays;
        if (powerOwner) {
            try {
                const saved = JSON.parse(localStorage.getItem(powerCacheKey));
                if (saved?.owner === powerOwner && saved.days) previous = {...saved.days,...powerDays};
            } catch { /* Use in-memory history. */ }
        }
        const log = new Map();
        for (const row of rows) {
            const date = getLogbookDateKey(row.date);
            if (date && valid(row.enginePowerRatio)) log.set(date,row.enginePowerRatio);
        }
        const next = {};
        const trace = Array.from({length:30},(_,i)=>{
            const date = new Date(end-(29-i)*86400000).toISOString().slice(0,10);
            const old = previous[date];
            let point = valid(old?.ratio) && /^#[0-9a-f]{6}$/i.test(old.tone) && typeof old.confirmed === "boolean"
                ? {ratio:old.ratio,tone:old.tone,confirmed:old.confirmed} : null;
            if (i === 29) {
                if (valid(liveRatio)) point = snapshot(liveRatio,false);
            } else if (!point?.confirmed && log.has(date)) {
                point = snapshot(log.get(date),true);
            }
            if (point) next[date] = point;
            // Display only. Never persist gray placeholders as daily observations.
            return point ?? (date <= "2026-12-24" ? {placeholder:true} : null);
        });
        powerDays = next;
        if (powerOwner) {
            try { localStorage.setItem(powerCacheKey,JSON.stringify({owner:powerOwner,days:next})); }
            catch { /* Storage blocked or full. */ }
        }
        return trace;
    }

    function renderEngineGauge(expected, required, ratio, review) {
        const card = document.querySelector("#boatyardPage .engine-power-hero");
        if (!card) return;
        let gauge = card.querySelector("canvas");
        gauge?.stopSweep?.();
        if (!Number.isFinite(ratio) || !Number.isFinite(expected) || !(required > 0)) {
            if (gauge) {
                gauge.remove();
                card.style.removeProperty("padding");
                for (const child of card.children) child.style.removeProperty("display");
            }
            return;
        }
        if (!gauge) {
            gauge = document.createElement("canvas");
            if (!gauge.getContext("2d")) return;
            gauge.width = 800;
            gauge.height = 740;
            gauge.setAttribute("role", "img");
            gauge.style.cssText =
                "display:block;width:100%;height:auto;max-width:480px;margin:auto;border-radius:inherit";
            for (const child of card.children) child.style.setProperty("display", "none", "important");
            card.style.removeProperty("padding");
            card.append(gauge);
        }
        // Use the unmodified calculated ratio for today; never sample the animated display.
        const trace = riverwatch.calc.engineDailyTrace;
        let fuel, fuelBucket = null;
        function refreshFuelClock() {
            const now = Date.now();
            const bucket = Math.floor(now / 600000);
            if (bucket === fuelBucket) return;
            fuelBucket = bucket;
            fuel = calculateEngineFuelState(new Date(now));
            const fuelLabel = fuel.remaining === null ? "Fuel data unavailable" :
                `Regular fuel ${fuel.remaining.toFixed(1)}%, ${fuel.status}; extra refuels ${fuel.extras}`;
            gauge.setAttribute(
                "aria-label",
                `Engine Power ${review}. Actual Power Ratio ${ratio.toFixed(2)}%. The displayed power drum has cosmetic motion. Expected CAGR ${expected.toFixed(3)}%. Required CAGR ${required.toFixed(3)}%. CAGR Gap ${(expected - required).toFixed(3)}%p. ${fuelLabel}. Power trend: ${trace.slice(0,-1).filter(p=>p?.confirmed).length} of 29 prior daily snapshots, today current calculated ratio ${ratio.toFixed(2)}%; white-tipped historical bars are provisional, gray bars mark missing history through December 24, 2026, later gaps indicate missing history.`,
            );
        }
        // Local clock only; reuse the visible instrument's existing frame loop without network polling.
        refreshFuelClock();
        // Preserve previously shown drums across a data refresh. Power samples only settled cosmetic needle motion.
        const firstNow=performance.now();
        const drums=gauge.rwDrums ||= {power:rwMakeDrumState(ratio,2,firstNow),fuel:rwMakeDrumState(fuel.remaining,1,firstNow),sampleAt:firstNow};
        let lastFrame = [0, ratio, 0, ratio, false];
        const paint = (phase, needle, strength = 0, trail = needle, ready = false) => {
            lastFrame = [phase, needle, strength, trail, ready];
            refreshFuelClock();
            const now=performance.now();
            rwSamplePowerDrum(drums,ratio,needle,now,ready);
            rwSetDrumValue(drums.fuel,fuel.remaining,1,now);
            drawEngineGauge(gauge, ratio, expected, required, review, phase, needle, needle, drums.power.value, strength, trail, fuel, trace,drums,now);
        };
        gauge.rwRepaint = () => paint(...lastFrame);
        const jitter = createEngineNeedleMotion();
        gauge.stopSweep = rwAnimateInstrument(gauge, 1600, (progress, phase, activeSeconds) => {
            if (progress < 1) {
                const fill = ratio * (1 - (1 - progress) ** 3);
                paint(phase, fill);
                return;
            }
            const { offset, trailOffset, strength } = jitter(activeSeconds);
            const needle = ratio * (1 + 0.05 * offset);
            const trail = ratio * (1 + 0.05 * trailOffset);
            paint(phase, needle, strength, trail, true);
        }, 0.25, now=>[drums.power,drums.fuel].some(d=>d.from!==d.to&&now-d.start<RW_DRUM_ROLL_MS));
    }

    // Scope applies only to the Portfolio Overview and its lower holding cards.
    // Engine Power, dashboard calculations, targets and history remain fleet-wide.
    let rwScopeChoice="ALL", rwScopeData=null, rwScopeFlight=null, rwScopeGeneration=0, rwScopeAt=0, rwScopeError=false;
    const rwScopeLabels={ALL:["All Fleet","전체 통합"],CAPTAIN:["Captain","내 계좌 통합"],HATCHLINGS:["Hatchlings","헤츨링 통합"],HATCHLING01:["Hatchling 01","헤츨링 1"],HATCHLING02:["Hatchling 02","헤츨링 2"],HATCHLING03:["Hatchling 03","헤츨링 3"]};
    const rwScopeT=(en,ko)=>document.documentElement.lang==="ko"?ko:en;
    function rwScopeLocalize(){
        const select=document.getElementById("rwPortfolioScope");if(!select)return;
        for(const o of select.options){const t=rwScopeLabels[o.value];if(t)o.textContent=rwScopeT(t[0],t[1]);}
        select.setAttribute("aria-label",rwScopeT("Portfolio scope","포트폴리오 조회 범위"));
        const retry=document.getElementById("rwScopeRetry");if(retry)retry.textContent=rwScopeT("Retry","재시도");
        const notice=document.getElementById("rwScopeNotice");if(notice&&rwScopeChoice!=="ALL")notice.textContent=rwScopeError?rwScopeT("Account data unavailable. Retry or select All Fleet.","계좌 조회 실패. 재시도 또는 전체 통합을 선택하세요."):rwScopeData?rwScopeT("Holdings only · Fleet targets unchanged","보유종목 기준 · 전체 항해 목표 유지"):rwScopeT("Loading account holdings…","계좌 보유종목 조회 중…");
    }
    function rwScopeReset(){
        rwScopeGeneration++;rwScopeChoice="ALL";rwScopeData=null;rwScopeFlight=null;rwScopeAt=0;rwScopeError=false;
        const panel=document.getElementById("rwScopePanel");if(panel)panel.hidden=true;
        const select=document.getElementById("rwPortfolioScope");if(select)select.value="ALL";
        const deck=document.getElementById("trimDeckList");if(deck){deck.disposeDeck?.();deck.replaceChildren();}
    }
    window.addEventListener("rw-scope-clear",rwScopeReset);
    window.addEventListener("rw-scope-refresh",()=>{rwScopeGeneration++;rwScopeData=null;rwScopeFlight=null;rwScopeAt=0;rwScopeError=false;});
    function rwScopeControl(){
        const p=document.getElementById("rwScopePanel"),s=document.getElementById("rwPortfolioScope"),notice=document.getElementById("rwScopeNotice"),retry=document.getElementById("rwScopeRetry");
        if(!p||!s)return "ALL";
        if(window.RWSecure?.role?.()!=="captain"){p.hidden=true;rwScopeChoice="ALL";return "ALL";}
        p.hidden=false;s.value=rwScopeChoice;s.onchange=()=>{rwScopeChoice=s.value;rwScopeError=false;rwRenderPortfolioDeck();};
        retry.onclick=()=>{rwScopeData=null;rwScopeError=false;rwRenderPortfolioDeck();};
        const scoped=rwScopeChoice!=="ALL";notice.hidden=!scoped;retry.hidden=!scoped||!rwScopeError;
        rwScopeLocalize();return rwScopeChoice;
    }
    function rwRenderPortfolioDeck(){
        const scope=rwScopeControl(),deck=document.getElementById("trimDeckList");if(!deck)return;
        if(scope==="ALL"){renderAssetDeck(deck,riverwatch.calc.allocationHoldings||[]);return;}
        function empty(message){deck.disposeDeck?.();deck.textContent=message;}
        if(!rwScopeData||Date.now()-rwScopeAt>600000){
            rwScopeData=null;empty(rwScopeError?rwScopeT("Account data unavailable","계좌 데이터 조회 실패"):rwScopeT("Loading account holdings…","계좌 보유종목 조회 중…"));
            if(rwScopeFlight||rwScopeError)return;
            const generation=rwScopeGeneration;
            const flight=window.RWSecure.ledgerView().then(d=>{if(generation!==rwScopeGeneration||window.RWSecure.role()!=="captain")return;rwScopeData=d;rwScopeAt=Date.now();})
              .catch(()=>{if(generation===rwScopeGeneration)rwScopeError=true;})
              .finally(()=>{if(rwScopeFlight===flight)rwScopeFlight=null;if(generation===rwScopeGeneration&&window.RWSecure.role()==="captain"&&rwScopeChoice!=="ALL")rwRenderPortfolioDeck();});
            rwScopeFlight=flight;return;
        }
        try{
            const v=window.RWPortfolioScope.build(rwScopeData,scope,getEnabledPortfolioConfig(),riverwatch.portfolio);
            if(v.value>0)renderAssetDeck(deck,v.holdings,v.value,true);
            else empty(rwScopeT("No holdings","보유종목 없음"));
        }catch{rwScopeError=true;rwScopeData=null;empty(rwScopeT("Account data unavailable","계좌 데이터 조회 실패"));rwScopeControl();}
    }

    function renderBoatyard() {
        const manualConfig = riverwatch.manualConfig || {};
        const enginePowerReviewDate = formatDisplayDate(manualConfig.ENGINE_POWER_REVIEW_DATE);
        setText("enginePowerReviewDate", enginePowerReviewDate ? `(${enginePowerReviewDate})` : "");

        const expectedCagr = toFiniteNumber(manualConfig.expectedCAGR);
        const requiredCagr = riverwatch.calc.requiredCAGR;
        const powerRatio = riverwatch.calc.enginePower;
        const cagrGap = Number.isFinite(expectedCagr) && Number.isFinite(requiredCagr)
            ? expectedCagr - requiredCagr
            : null;

        setText("boatyardExpectedCagr", Number.isFinite(expectedCagr) ? `${expectedCagr.toFixed(2)}%` : "-");
        setText("boatyardRequiredCagr", Number.isFinite(requiredCagr) ? `${requiredCagr.toFixed(2)}%` : "-");
        if (Number.isFinite(cagrGap)) {
            const gapEl = document.getElementById("boatyardCagrGap");
            if (gapEl) {
                const direction = cagrGap >= 0 ? "▲" : "▼";
                const tone = cagrGap >= 0 ? "gap-up" : "gap-down";
                gapEl.innerHTML = `<span class="target-gap-direction ${tone}">${direction}</span> ${Math.abs(cagrGap).toFixed(2)}%p`;
            }
        } else setText("boatyardCagrGap", "-");
        setText("boatyardPowerRatio", Number.isFinite(powerRatio) ? `${powerRatio.toFixed(2)}%` : "-");

        renderEngineGauge(expectedCagr, requiredCagr, powerRatio, enginePowerReviewDate);

        rwRenderPortfolioDeck();
    }

    function renderAssetDeck(root, holdings, scopedPosition=null, isScoped=false) {
        root.disposeDeck?.();
        const key = "riverwatch.boatyard.deckView";
        let mode = root.deckMode;
        try {
            mode ??= window.localStorage.getItem(key);
        } catch {}
        const groups = [],
            assets = [];
        const icons = ["GROWTH_ETF", "CORE_ETF", "DIVIDEND", "GOLD", "CRYPTO", "INDIVIDUAL"];
        const denominator = isScoped ? scopedPosition : Number(riverwatch.calc.currentPosition);
        for (const h of holdings) {
            const members = Object.values(h.members || {});
            const group = {
                name: h.displayLabel || h.configId,
                v: h.valueKRW,
                b: h.costBasisKRW,
                quantity: h.quantity,
                rule: isScoped ? null : [h.target, h.controlType],
                icon: icons.indexOf(h.configId),
                count: members.length,
                historyTickers: members.map(m => m.name),
                historyWeights: Object.fromEntries(members.map(m => [String(m.name).toUpperCase(), m.v])),
            };
            groups.push(group);
            for (const member of members)
                assets.push({
                    ...member,
                    icon: group.icon,
                    rule: members.length === 1 && group.icon !== 5 ? group.rule : null,
                    parent: group.rule,
                    parentValue: group.v,
                });
        }
        const total = groups.reduce((s, g) => s + g.v, 0),
            cost = groups.reduce((s, g) => s + g.b, 0);
        if (!(total > 0)) {
            root.textContent = "Waiting for portfolio data.";
            return;
        }
        const allocationBase = denominator > 0 ? denominator : total;
        const weight = (v) => (100 * v) / allocationBase;
        root.innerHTML = `<style>
    #trimDeckList.rw-assets{display:block!important;max-width:540px;margin:0 auto}
    .rw-assets .rw-tabs{display:flex;gap:6px;margin:12px 0}
    .rw-assets .rw-tabs button{flex:1;min-width:0;background:#11283a;color:#c3d6e8;font:600 13px system-ui;border:none;border-radius:9px;padding:11px 1px;cursor:pointer}
    .rw-assets .rw-tabs button[aria-pressed=true]{color:#052132;background:#59e4ff}
    .rw-assets canvas{display:block;width:100%;height:auto;cursor:pointer}
    .rw-assets .rw-ring{border-radius:16px}
    .rw-assets .rw-ring-shell{position:relative;width:100%;min-width:0}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav{position:absolute;top:68%;left:12.7%;width:30.1%;height:6%;max-height:28px;display:flex;align-items:stretch;gap:5px;z-index:2}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav[hidden]{display:none!important}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav button{flex:1;min-width:0;min-height:22px!important;height:100%!important;max-height:28px!important;margin:0!important;padding:0!important;display:flex;align-items:center;justify-content:center;background:#123243!important;color:#65e1f6!important;border:1px solid #3d7185!important;border-radius:5px!important;box-shadow:none!important;touch-action:manipulation;cursor:pointer}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav button svg{width:14px;height:14px;display:block;flex:none}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav button:active:not(:disabled){background:#23576b!important;border-color:#65e1f6!important}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav button:disabled{opacity:.42;cursor:default}
    #dashboard #boatyardPage #trimDeckList .rw-ring-nav button:focus-visible{outline:2px solid #65e1f6;outline-offset:2px}
    @media(max-width:340px){#dashboard #boatyardPage #trimDeckList .rw-ring-nav button{min-height:20px!important}}
    .rw-assets .rw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
    .rw-assets .rw-asset{display:block;width:100%;position:relative;overflow:hidden;border:0;border-radius:7% / 5.2%;background:transparent;padding:0;cursor:pointer;isolation:isolate}
    .rw-assets .rw-asset[aria-pressed=true]{box-shadow:0 0 14px var(--halo)}
    .rw-asset::before,.rw-asset::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0}
    .rw-asset::before{background:radial-gradient(circle at 50% 29%,var(--halo),transparent 25%);mix-blend-mode:screen}
    .rw-asset::after{background:linear-gradient(112deg,transparent 35%,#b8faff0c 43%,#ffffff35 50%,#b8faff0c 57%,transparent 65%)}
    .rw-asset.rw-enter{animation:rwDeal .48s ease-out var(--delay) backwards}
    .rw-asset.rw-lit::before{animation:rwGlow 4.8s ease-in-out var(--delay) infinite}
    .rw-asset.rw-lit::after{animation:rwFoil 10s linear var(--wait) infinite}
    .rw-asset.rw-lit[aria-pressed=true]::after{animation:rwSelected .85s ease-out}
    @keyframes rwDeal{from{opacity:0;transform:translateY(14px) scale(.975)}to{opacity:1;transform:none}}
    @keyframes rwGlow{0%,100%{opacity:.12}50%{opacity:.64}}
    @keyframes rwFoil{0%{opacity:0;transform:translateX(-100%)}3%,13%{opacity:.7}16%,100%{opacity:0;transform:translateX(100%)}}
    @keyframes rwSelected{0%{opacity:0;transform:translateX(-100%)}50%{opacity:1}100%{opacity:0;transform:translateX(100%)}}
    </style><div class="rw-tabs"><button type="button">Asset Groups</button><button type="button">Holdings</button><button type="button">All Assets</button></div>
    <div class="rw-ring-shell">
      <canvas class="rw-ring" width="800" height="770" role="img" aria-label="Portfolio allocation"></canvas>
      <div class="rw-ring-nav" role="group" aria-label="Asset selection" hidden>
        <button type="button" data-ring-dir="-1" aria-label="Previous asset" title="Previous asset"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 L8 12 L15 19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" data-ring-dir="1" aria-label="Next asset" title="Next asset"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5 L16 12 L9 19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>
    </div>
    <section class="rw-grid"></section>`;
        root.classList.add("rw-assets");
        const colors = [
                "#51e0ff",
                "#628aff",
                "#54eabf",
                "#ffc57d",
                "#b59aff",
                "#ff8596",
                "#6dc5ff",
                "#e79fe5",
                "#ccda80",
            ],
            tau = 2 * Math.PI,
            fmt = (v) => Math.round(v).toLocaleString("en-US"),
            pct = (v) => v.toFixed(2) + "%";
        // Reuse the exact front-card emblem in the expanded history header.
        function drawAssetSymbol(c,icon,i,col) {
            function grad(x,y,u,v,...cl) {
                const g=c.createLinearGradient(x,y,u,v);
                cl.forEach((a,j)=>g.addColorStop(j/(cl.length-1),a));
                return g;
            }
            function line(P,s,w=1,f=null,close=false) {
                c.beginPath();
                P.forEach(([x,y])=>c.lineTo(x,y));
                if(close)c.closePath();
                if(f){c.fillStyle=f;c.fill();}
                if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke();}
            }
            c.save();
            let metal = grad(-25, -30, 27, 29, "#ffffff", col, "#173044", col, "#ffffff"),
                light = grad(-20, -20, 25, 25, "#fff", col, col + "45");
            function face(p, f = metal) {
                line(p, col, 0.7, f, true);
            }
            c.shadowColor = col + "77";
            c.shadowBlur = 10;
            if (icon === 0) {
                face(
                    [
                        [-28, 18],
                        [0, -29],
                        [28, 18],
                        [0, 4],
                    ],
                    light,
                );
                face(
                    [
                        [0, -29],
                        [0, 4],
                        [28, 18],
                    ],
                    metal,
                );
                face([
                    [-19, 25],
                    [0, 12],
                    [19, 25],
                    [0, 19],
                ]);
            } else if (icon === 1) {
                for (let j = 2; j >= 0; j--) {
                    let y = -13 + j * 13;
                    face(
                        [
                            [-30, y],
                            [0, y + 16],
                            [30, y],
                            [30, y + 5],
                            [0, y + 21],
                            [-30, y + 5],
                        ],
                        metal,
                    );
                }
                face(
                    [
                        [-30, -13],
                        [0, -29],
                        [30, -13],
                        [0, 3],
                    ],
                    light,
                );
                face(
                    [
                        [-13, -13],
                        [0, -20],
                        [13, -13],
                        [0, -6],
                    ],
                    "#102344",
                );
            } else if (icon === 2) {
                for (let j = 0; j < 3; j++)
                    for (let d of [-1, 1]) {
                        c.save();
                        c.scale(d, 1);
                        c.translate(0, j * 14 - 11);
                        face(
                            [
                                [2, 9],
                                [6, -3],
                                [24, -11],
                                [20, 0],
                            ],
                            j % 2 ? metal : light,
                        );
                        c.restore();
                    }
                face(
                    [
                        [0, -32],
                        [6, -22],
                        [0, -12],
                        [-6, -22],
                    ],
                    light,
                );
                line(
                    [
                        [0, -9],
                        [0, 31],
                    ],
                    col,
                    1.8,
                );
            } else if (icon === 3) {
                for (let [x, y] of [
                    [-15, 8],
                    [14, 8],
                    [0, -12],
                ]) {
                    c.save();
                    c.translate(x, y);
                    face([
                        [-15, 10],
                        [-10, -3],
                        [7, -3],
                        [12, 10],
                    ]);
                    face(
                        [
                            [-10, -3],
                            [-2, -10],
                            [15, -10],
                            [7, -3],
                        ],
                        light,
                    );
                    face(
                        [
                            [7, -3],
                            [15, -10],
                            [19, 3],
                            [12, 10],
                        ],
                        "#9e662a",
                    );
                    c.restore();
                }
            } else if (icon === 4) {
                for (let j = 0; j < 3; j++) {
                    c.rotate(tau / 3);
                    face(
                        [
                            [0, -3],
                            [-25, -17],
                            [0, -31],
                            [25, -17],
                            [17, -13],
                            [0, -22],
                            [-9, -17],
                            [8, -7],
                        ],
                        light,
                    );
                }
            } else {
                c.rotate((i - 5) * 0.32);
                let pts = [
                    [0, -27],
                    [27, 0],
                    [0, 27],
                    [-27, 0],
                ];
                for (let j = 0; j < 4; j++) {
                    line([pts[j], pts[(j + 1) % 4]], col, 1.5);
                    line([pts[j], [0, 0]], col + "95", 1);
                }
                for (let [x, y] of pts)
                    face(
                        [
                            [x - 5, y],
                            [x, y - 5],
                            [x + 5, y],
                            [x, y + 5],
                        ],
                        light,
                    );
                face(
                    [
                        [0, -10],
                        [9, 0],
                        [0, 10],
                        [-9, 0],
                    ],
                    light,
                );
            }
            c.restore();
        }
        function makeHistorySymbol(row,i) {
            const canvas=document.createElement("canvas");
            canvas.width=96;canvas.height=96;
            canvas.className="rw-history-symbol";
            canvas.setAttribute("aria-hidden","true");
            const c=canvas.getContext("2d");
            if(c){
                c.translate(48,48);c.scale(1.1,1.1);
                drawAssetSymbol(c,row.icon,i,colors[i%colors.length]);
            }
            return canvas;
        }
        function drawCard(cv, row, i, on = false) {
            const c = cv.getContext("2d"),
                { name, v, b, rule, icon } = row,
                col = colors[i % colors.length],
                gain = v - b,
                sign = gain > 0 ? "+" : gain < 0 ? "−" : "",
                ink = gain > 0 ? "#ff8186" : "#7db7ff",
                white = "#edf6ff",
                grey = "#9cb1c6",
                wt = weight(v);
            c.setTransform(3, 0, 0, 3, 0, 0);
            c.clearRect(0, 0, 200, 270);
            const type = ["GROWTH", "CORE", "DIVIDEND", "GOLD", "CRYPTO", "EQUITY"][icon < 0 ? 5 : icon];
            function grad(x, y, u, v, ...cl) {
                let g = c.createLinearGradient(x, y, u, v);
                cl.forEach((a, j) => g.addColorStop(j / (cl.length - 1), a));
                return g;
            }
            function line(P, s, w = 1, f = null, close = false) {
                c.beginPath();
                P.forEach(([x, y]) => c.lineTo(x, y));
                if (close) c.closePath();
                if (f) {
                    c.fillStyle = f;
                    c.fill();
                }
                if (s) {
                    c.lineWidth = w;
                    c.strokeStyle = s;
                    c.stroke();
                }
            }
            function txt(t, x, y, size, co, weight = 500, align = "left", max = 177) {
                c.font = weight + " " + size + 'px "DejaVu Sans","Noto Sans CJK KR",system-ui,sans-serif';
                c.fillStyle = co;
                c.textAlign = align;
                c.fillText(typeof rwTranslate === "function" ? rwTranslate(t) : t, x, y, max);
            }
            function frame(d) {
                c.beginPath();
                c.roundRect(d, d, 200 - 2 * d, 270 - 2 * d, 14 - d * 0.55);
            }
            c.save();
            frame(1);
            c.clip();
            c.fillStyle = grad(0, 0, 180, 230, "#122437", "#07101e", "#0c1c2c");
            c.fillRect(0, 0, 200, 270);
            let aura = c.createRadialGradient(100, 81, 1, 100, 81, 111);
            aura.addColorStop(0, col + "43");
            aura.addColorStop(1, col + "00");
            c.fillStyle = aura;
            c.fillRect(0, 0, 200, 150);
            for (let j = -120; j < 240; j += 7)
                line(
                    [
                        [j, 0],
                        [j + 112, 137],
                    ],
                    col + "0e",
                    0.55,
                );
            for (let j = 0; j < 6; j++) {
                let pts = [];
                for (let x = 0; x <= 200; x += 2)
                    pts.push([
                        x,
                        110 + 3 * j + 6 * Math.sin(x * 0.043 + j * 0.3 + i) + 10 * Math.cos(x * 0.022 + j * 0.16),
                    ]);
                line(pts, col + "36", 0.6);
            }
            c.save();
            c.translate(100, 78);
            function ring(r, co, w) {
                c.beginPath();
                c.arc(0, 0, r, 0, Math.PI * 2);
                c.strokeStyle = co;
                c.lineWidth = w;
                c.stroke();
            }
            ring(42, col + "40", 0.6);
            ring(38, col + "72", 0.55);
            ring(35, "#ffffff1b", 0.4);
            for (let j = 0; j < 48; j++) {
                c.rotate(Math.PI / 24);
                line(
                    [
                        [0, 39],
                        [0, j % 6 ? 41 : 45],
                    ],
                    j % 6 ? col + "60" : col,
                    0.8,
                );
            }
            drawAssetSymbol(c,icon,i,col);
            c.restore();
            txt(name, 13, 25, name === "INDIVIDUAL" ? 14 : 17, white, 700, "left", 142);
            txt("0" + (i + 1), 186, 24, 11, col, 600, "right");
            txt(type, 100, 137, 10, col, 700, "center");
            line(
                [
                    [12, 145],
                    [188, 145],
                ],
                col + "66",
                0.7,
            );
            txt(
                row.count > 1
                    ? row.count + " holdings"
                    : row.quantity.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " sh.",
                13,
                166,
                12,
                grey,
                500,
                "left",
                93,
            );
            txt(b > 0 ? sign + pct(Math.abs(gain / b) * 100) : "—", 187, 166, 15, ink, 700, "right", 84);
            txt("VALUE", 13, 189, 12, grey);
            txt("₩" + fmt(v), 187, 189, 14, white, 600, "right");
            txt("P/L", 13, 210, 12, grey);
            txt(sign + "₩" + fmt(Math.abs(gain)), 187, 210, 14, ink, 700, "right");
            line(
                [
                    [13, 220],
                    [187, 220],
                ],
                "#294056",
                0.6,
            );
            txt("WT.", 13, 238, 11.5, grey);
            txt(pct(wt), 45, 238, 12.5, col, 700);
            if (rule) {
                let delta = wt - rule[0],
                    warn = rule[1] === "MIN" ? delta < 0 : delta > 0;
                txt((rule[1] === "MIN" ? "MIN " : "MAX ") + rule[0] + "%", 187, 238, 12, white, 500, "right");
                txt("GAP", 13, 257, 11, grey);
                txt(
                    (delta > 0 ? "+" : "") + delta.toFixed(2) + "%p",
                    187,
                    257,
                    12.5,
                    warn ? "#ffbd79" : "#67e4c0",
                    700,
                    "right",
                );
            } else if (row.parent)
                txt(
                    "GROUP " + (row.parent[1] === "MAX" ? "MAX " : "MIN ") + row.parent[0] + "%",
                    187,
                    257,
                    11.5,
                    grey,
                    500,
                    "right",
                );
            c.restore();
            frame(1);
            c.strokeStyle = on ? col : grad(0, 0, 200, 270, col, col + "46", "#49617b", col + "80");
            c.lineWidth = on ? 2 : 1.1;
            c.stroke();
        }
        // MIN/MAX targets use the same portfolio denominator as the existing
        // weight calculation. A group-only rule is never a ticker's own target.
        function overviewTarget(row) {
            const rule = row.rule || row.parent;
            if(!rule || !Number.isFinite(rule[0]) || rule[0]<0 || !["MIN","MAX"].includes(rule[1]))return null;
            const direct=!!row.rule,actual=direct?row.v:row.parentValue;
            if(!Number.isFinite(actual))return null;
            const gap=weight(actual)-rule[0],met=rule[1]==="MIN"?gap>=-1e-9:gap<=1e-9;
            return {direct,type:rule[1],weight:rule[0],gap,met,amount:direct?allocationBase*rule[0]/100:null};
        }
        function overviewAmount(value){
            if(!Number.isFinite(value))return "—";
            const abs=Math.abs(value),units=[[1e9,"B"],[1e6,"M"],[1e3,"K"]];
            for(const [n,unit] of units)if(abs>=n)return (value/n).toFixed(1).replace(/\.0$/,"")+unit;
            return fmt(value);
        }
        function paint(cv, list, sel, progress = 1, phase = 0, layout = sel<0?0:1, barProgress = 1) {
            const h = 385;
            if (cv.height !== 2 * h) cv.height = h * 2;
            const c = cv.getContext("2d"),
                X = 200-89*layout,
                Y = 176-12*layout,
                ringScale = 1-.33*layout,
                white = "#effaff",
                gray = "#8da8bf",
                cyan = colors[0],
                font = '"DejaVu Sans","Noto Sans CJK KR",system-ui,sans-serif';
            c.setTransform(2, 0, 0, 2, 0, 0);
            function text(s, x, y, size, color = white, weight = 500, align = "center", max = 390) {
                c.font = weight + " " + size + "px " + font;
                c.fillStyle = color;
                c.textAlign = align;
                c.fillText(typeof rwTranslate === "function" ? rwTranslate(s) : s, x, y, max);
            }
            function rect(x, y, w, h, col) {
                c.fillStyle = col;
                c.fillRect(x, y, w, h);
            }
            function arc(r, a, b, color, width) {
                c.beginPath();
                c.arc(X, Y, r*ringScale, a, b);
                c.strokeStyle = color;
                c.lineWidth = width*ringScale;
                c.stroke();
            }
            let bg = c.createRadialGradient(200, 175, 25, 200, 175, 300);
            bg.addColorStop(0, "#103043");
            bg.addColorStop(0.66, "#081b2b");
            bg.addColorStop(1, "#051322");
            rect(0, 0, 400, h, bg);
            text("Portfolio Overview", 16, 31, 17, white, 700, "left");
            text("KRW", 384, 30, 11, gray, 500, "right");
            for (let j = 0; j < 100; j++)
                arc(
                    j % 5 ? 124 : 126,
                    (j * tau) / 100,
                    (j * tau) / 100 + 0.006,
                    j % 5 ? "#345264" : "#819bb0",
                    j % 5 ? 3 : 7,
                );
            arc(102, 0, tau, "#102e40", 26);
            arc(84, 0, tau, "#23485a", 0.8);
            // Independent scan track: the actual allocation sectors never rotate.
            if (phase) {
                const sweep = phase * 1.15 - Math.PI / 2;
                for (let j=0;j<12;j++) {
                    c.globalAlpha = (12-j)/12 * .97;
                    arc(132, sweep-(j+1)*.065, sweep-j*.065, "#88f1ff", 3.8);
                }
                c.globalAlpha=1;
                arc(83, sweep-.30, sweep+.02, "#8becf8", 2.2);
            }
            let start = -Math.PI / 2;
            list.forEach(({ v: value }, j) => {
                const end = start + (tau * value) / total,
                    gap = Math.min(0.013, (end - start) * 0.1),
                    stop = Math.min(end - gap, progress * tau - Math.PI / 2);
                if (stop > start + gap) {
                    c.globalAlpha = sel < 0 || sel === j ? 1 : 0.23;
                    if (sel === j) {
                        c.shadowColor = colors[j % colors.length];
                        c.shadowBlur = 20;
                    }
                    arc(sel === j ? 105 : 102, start + gap, stop, colors[j % colors.length], sel === j ? 30 : 26);
                    c.shadowBlur = 0;
                    arc(sel === j ? 119 : 114, start + gap, stop, "#ffffff60", 1);
                    c.globalAlpha = 1;
                }
                start = end;
            });
            const { name: label, v: val, b: base } = list[sel] || { name: "ALL ASSETS", v: total, b: cost },
                pnl = val - base,
                sign = pnl > 0 ? "+" : pnl < 0 ? "−" : "",
                tone = pnl >= 0 ? "#ff7783" : "#68aaff";
            const current=list[sel],target=current?overviewTarget(current):null;
            if(sel<0){
                text(label,X,145,13,cyan,700,"center",159);
                text("₩"+fmt(total),X,181,19,white,700,"center",159);
                text(assets.length+" HOLDINGS",X,207,11,gray,600);
            }else{
                const targetColor=target?.met?"#54eabf":"#ffc57d";
                const translated=s=>typeof rwTranslate==="function"?rwTranslate(s):s;
                text(label,X,Y-28,13,colors[sel%colors.length]||cyan,700,"center",112);
                text(pct(weight(val)),X,Y+3,25,white,700,"center",118);
                if(target){
                    const ruleLabel=translated((target.direct?"":"GROUP ")+target.type);
                    text(ruleLabel+" "+pct(target.weight),X,Y+25,10.5,gray,650,"center",118);
                    const gapLabel=(target.gap>0?"+":"")+target.gap.toFixed(2)+"%p";
                    text(gapLabel+" · "+translated(target.met?"MET":"NOT MET"),X,Y+41,10.3,targetColor,700,"center",116);
                }else text("—",X,Y+25,11,gray,600);
                // Selected holding: both vertical columns share the same zero
                // baseline and KRW scale; the gain/loss is colored only where
                // the two amounts differ. No OHLC values are implied.
                if(layout>.64 && Number.isFinite(base)&&Number.isFinite(val)&&base>=0&&val>=0){
                    c.save();
                    c.globalAlpha=Math.min(1,(layout-.64)/.36);
                    const top=92,bottom=270,left=227,right=384,barW=40;
                    const threshold=target?.direct?target.amount:null;
                    const max=Math.max(base,val,threshold??0,1)*1.12;
                    const yFor=v=>bottom-(bottom-top)*v/max;
                    const barEase=1-(1-barProgress)**3,shownBase=base*barEase,shownValue=val*barEase;
                    const selectedColor=colors[sel%colors.length]||cyan;
                    rect(212,63,1,235,"#294859");
                    for(let i=0;i<=4;i++){
                        const yy=bottom-(bottom-top)*i/4;
                        rect(left,yy,right-left,1,i===0?"#527083":"#243d4c");
                    }
                    function bar(x,amount,col){
                        const y=yFor(amount),height=bottom-y;
                        if(height<=0)return;
                        let g=c.createLinearGradient(x,y,x,bottom);
                        g.addColorStop(0,col);g.addColorStop(1,"#13394a");
                        rect(x,y,barW,height,g);
                        c.strokeStyle=col;c.lineWidth=.8;c.strokeRect(x+.4,y+.4,barW-.8,Math.max(0,height-.8));
                    }
                    const costX=247,valueX=326;
                    bar(costX,shownBase,"#7899ad");
                    bar(valueX,shownValue,selectedColor);
                    if(pnl>0&&shownValue>shownBase)rect(valueX,yFor(shownValue),barW,yFor(shownBase)-yFor(shownValue),tone+"d9");
                    if(pnl<0&&shownBase>shownValue){
                        rect(costX,yFor(shownBase),barW,yFor(shownValue)-yFor(shownBase),tone+"c9");
                    }
                    if(threshold!==null){
                        const yy=yFor(threshold);
                        c.save();c.setLineDash([4,3]);c.strokeStyle=targetColor;c.lineWidth=1.2;
                        c.beginPath();c.moveTo(left,yy);c.lineTo(right,yy);c.stroke();c.restore();
                        text(translated(target.type)+" "+overviewAmount(threshold),right,73,11,targetColor,700,"right",154);
                    }else text("NO INDIVIDUAL TARGET",305,73,10,gray,600,"center",159);
                    text(overviewAmount(base),costX+barW/2,Math.max(top-6,yFor(shownBase)-7),12,white,700,"center",70);
                    text(overviewAmount(val),valueX+barW/2,Math.max(top-6,yFor(shownValue)-7),12,white,700,"center",70);
                    text("COST",costX+barW/2,288,11,gray,650,"center",70);
                    text("VALUE",valueX+barW/2,288,11,selectedColor,650,"center",70);
                    c.restore();
                }
            }
            rect(15, 318, 370, 1, "#203848");
            ["COST", "PROFIT / LOSS", "RETURN"].forEach((l, j) => {
                let x = [74, 209, 337][j];
                if (j) rect(x - 66, 335, 1, 38, "#243b49");
                text(l, x, 346, 10.8, gray, 600);
                text(
                    [fmt(base), sign + fmt(Math.abs(pnl)), base > 0 ? sign + pct(Math.abs(pnl / base) * 100) : "—"][j],
                    x,
                    369,
                    15,
                    j ? tone : white,
                    700,
                    "center",
                    121,
                );
            });
        }
        const grid = root.querySelector(".rw-grid"),
            cv = root.querySelector(".rw-ring"),
            tabs = root.querySelectorAll(".rw-tabs button"),
            ringNav = root.querySelector(".rw-ring-nav"),
            ringButtons = [...ringNav.querySelectorAll("[data-ring-dir]")];
        let list,
            sel = -1, flipped = -1, flipBusy = false, flipRevision = 0,
            stopRing, ringProgress=1, ringPhase=0,
            layoutAmount=0, layoutTarget=0, barProgress=1, lastOverviewFrame=null;
        // Match the clockwise order of actual, visible pie sectors.
        // Zero-value holdings remain selectable from their cards, but do not
        // exist as a sector for ring navigation.
        function adjacentRingAsset(rows,current,step){
            if(current<0||!rows.length)return -1;
            for(let offset=1;offset<rows.length;offset++){
                const next=(current+offset*step+rows.length)%rows.length;
                if(Number.isFinite(rows[next].v)&&rows[next].v>0)return next;
            }
            return -1;
        }
        function updateRingNav(){
            const visible=sel>=0&&layoutAmount>=.92;
            if(ringNav.hidden===visible)ringNav.hidden=!visible;
            ringButtons.forEach(button=>{
                const step=Number(button.dataset.ringDir);
                const next=adjacentRingAsset(list,sel,step);
                const label=step<0?"Previous asset":"Next asset";
                const translated=typeof rwTranslate==="function"?rwTranslate(label):label;
                if(button.getAttribute("aria-label")!==translated)button.setAttribute("aria-label",translated);
                if(button.title!==translated)button.title=translated;
                const disabled=next<0;
                if(button.disabled!==disabled)button.disabled=disabled;
            });
        }
        ringButtons.forEach(button=>button.onclick=()=>{
            if(flipBusy)return;
            const next=adjacentRingAsset(list,sel,Number(button.dataset.ringDir));
            if(next>=0)select(next);
        });
        function renderDeckCard(i) {
            const slot=grid.children[i], btn=slot?.querySelector(".rw-asset"), expand=slot?.querySelector(".rw-history-expand");
            if(!btn || !list[i])return;
            const back=flipped===i;
            grid.classList.toggle("rw-has-back",flipped>=0);
            btn.classList.toggle("rw-history-flipped",back);
            btn.setAttribute("aria-pressed",String(sel===i));
            btn.setAttribute("aria-expanded",String(back));
            if(expand)expand.hidden=!back;
            if(back && window.RWPriceHistory) window.RWPriceHistory.drawBack(btn.firstChild,list[i]);
            else drawCard(btn.firstChild,list[i],i,sel===i);
        }
        // Rotate the existing card edge-on, swap its canvas, then rotate the
        // opposite face into view. The wrapper transform leaves card sizing intact.
        async function flipCard(i) {
            if(flipBusy||!list[i])return;
            flipBusy=true;
            const revision=++flipRevision, was=flipped, next=was===i?-1:i;
            const turns=[...new Set([was,i].filter(j=>j>=0))].map(j=>({
                slot:grid.children[j], direction:j===was?-1:1
            })).filter(t=>t.slot);
            const requested=next>=0?window.RWPriceHistory?.load(list[next],()=>{if(revision===flipRevision&&root.contains(grid)&&flipped===next)renderDeckCard(next);}):null;
            const angle=(v)=>"perspective(850px) rotateY("+v+"deg)";
            const half=(entry,from,to,easing)=>{
                const slot=entry.slot;
                const begin=angle(from),end=angle(to);
                slot.style.transform=begin;
                if(typeof slot.animate==="function"){
                    try{
                        const anim=slot.animate([{transform:begin},{transform:end}],{duration:250,easing,fill:"forwards"});
                        return anim.finished.catch(()=>{}).then(()=>{slot.style.transform=end;anim.cancel();});
                    }catch{}
                }
                // CSS transition fallback for older mobile web views.
                return new Promise(resolve=>{
                    slot.style.transition="none";void slot.offsetWidth;
                    slot.style.transition="transform 250ms "+easing;slot.style.transform=end;
                    setTimeout(()=>{slot.style.transition="";resolve();},275);
                });
            };
            turns.forEach(t=>t.slot.classList.add("rw-history-turning"));
            try{
                await Promise.all(turns.map(t=>half(t,0,t.direction*90,"ease-in")));
                if(revision!==flipRevision||!root.contains(grid))return;
                flipped=next;
                select(next);
                if(was>=0)renderDeckCard(was);
                renderDeckCard(i);
                await Promise.all(turns.map(t=>half(t,-t.direction*90,0,"ease-out")));
            }finally{
                turns.forEach(t=>{t.slot.style.transform="";t.slot.style.transition="";t.slot.classList.remove("rw-history-turning");});
                if(revision===flipRevision)flipBusy=false;
            }
            if(revision!==flipRevision||!root.contains(grid))return;
            if(requested)requested.then(()=>{if(root.contains(grid)&&flipped===next)renderDeckCard(next);});
        }
        function select(j) {
            if(flipped>=0 && flipped!==j){const old=flipped;flipped=-1;renderDeckCard(old);}
            if(sel!==j){
                layoutTarget=j<0?0:1;
                barProgress=j<0?1:0;
                lastOverviewFrame=null;
            }
            sel = j;
            const current = list[j];
            cv.setAttribute("aria-label", current
                ? current.name + " · Cost ₩" + fmt(current.b) + " · Value ₩" + fmt(current.v) + " · " + pct(weight(current.v)) +
                    (()=>{const t=overviewTarget(current);return t?" · "+(t.direct?"":"Group ")+t.type+" "+pct(t.weight)+" · "+(t.met?"Met":"Not met"):"";})()
                : "All assets · ₩" + fmt(total) + " · " + assets.length + " holdings");
            for (const [i, slot] of Array.from(grid.children).entries()) {
                const btn=slot.querySelector(".rw-asset");
                if(btn && btn.getAttribute("aria-pressed")!==String(i===j))renderDeckCard(i);
            }
            updateRingNav();
            paint(cv, list, sel, ringProgress, ringPhase, layoutAmount, barProgress);
        }
        const observer = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                const target = entry.target;
                if (!root.contains(target)) continue;
                target.classList.toggle("rw-lit", entry.isIntersecting && !document.hidden);
                if (entry.isIntersecting) target.classList.add("rw-enter");
            }
        });
        function visibility() {
            for (const b of grid.querySelectorAll(".rw-asset")) {
                if (document.hidden) b.classList.remove("rw-lit");
                else {
                    observer.unobserve(b);
                    observer.observe(b);
                }
            }
        }
        function switchMode(next) {
            flipRevision++;flipBusy=false;
            observer.disconnect();
            list = next === "stocks" ? assets : groups;
            stopRing?.();
            layoutAmount=0;layoutTarget=0;barProgress=1;lastOverviewFrame=null;
            flipped=-1;
            grid.classList.remove("rw-has-back");
            window.RWPriceHistory?.close();
            grid.replaceChildren();
            tabs[0].setAttribute("aria-pressed", String(list === groups));
            tabs[1].setAttribute("aria-pressed", String(list === assets));
            list.forEach((row, i) => {
                row.historyAccent=colors[i % colors.length];
                const slot = document.createElement("div"),
                    btn = document.createElement("button"),
                    expand = document.createElement("button"),
                    face = document.createElement("canvas");
                slot.className="rw-asset-slot";
                expand.className="rw-history-expand";
                expand.type="button";
                expand.textContent="⛶";
                expand.title="Price history";
                expand.setAttribute("aria-label",row.name+" · Expand price history");
                expand.hidden=true;
                expand.onclick=e=>{e.stopPropagation();window.RWPriceHistory?.show(row,"3M",makeHistorySymbol(row,i));};
                btn.className = "rw-asset";
                btn.type = "button";
                btn.style.setProperty("--halo", colors[i % colors.length] + "68");
                btn.style.setProperty("--delay", Math.min(i, 6) * 75 + "ms");
                btn.style.setProperty("--wait", (i % 9) * 0.91 + 1 + "s");
                btn.setAttribute(
                    "aria-label",
                    row.name +
                        " · Value ₩" +
                        fmt(row.v) +
                        ", P/L ₩" +
                        fmt(row.v - row.b) +
                        ", Weight " +
                        pct(weight(row.v)),
                );
                face.width = 600;
                face.height = 810;
                btn.append(face);
                slot.append(btn,expand);
                grid.append(slot);
                btn.onclick = () => flipCard(i);
                observer.observe(btn);
            });
            select(-1);
            stopRing = rwAnimateInstrument(cv, 1250, (p, phase) => {
                ringProgress=1-(1-p)**3;ringPhase=phase;
                const now=performance.now(),dt=lastOverviewFrame===null?0:Math.min(80,now-lastOverviewFrame);
                lastOverviewFrame=now;
                layoutAmount+=(layoutTarget-layoutAmount)*Math.min(1,dt/120);
                if(Math.abs(layoutTarget-layoutAmount)<.005)layoutAmount=layoutTarget;
                if(layoutAmount>.64&&sel>=0)barProgress=Math.min(1,barProgress+dt/620);
                updateRingNav();
                paint(cv, list, sel, ringProgress, ringPhase, layoutAmount, barProgress);
            }, .15);
        }
        tabs.forEach(
            (btn, i) =>
                (btn.onclick = () => {
                    if(flipBusy)return;
                    if (i === 2) {
                        select(-1);
                        return;
                    }
                    root.deckMode = i === 1 ? "stocks" : "groups";
                    try {
                        window.localStorage.setItem(key, root.deckMode);
                    } catch {}
                    switchMode(root.deckMode);
                }),
        );
        cv.onclick = (e) => {
            if(flipBusy)return;
            const r = cv.getBoundingClientRect(),
                x = ((e.clientX - r.left) * 400) / r.width - (200-89*layoutAmount),
                y = ((e.clientY - r.top) * 385) / r.height - (176-12*layoutAmount),
                d = Math.hypot(x, y)/(1-.33*layoutAmount);
            if (d < 82) {
                select(-1);
                return;
            }
            if (d > 132) return;
            let v = (((Math.atan2(y, x) + tau * 1.25) % tau) / tau) * total;
            const j = list.findIndex((a) => (v -= a.v) <= 0);
            select(j === sel ? -1 : j);
        };
        document.addEventListener("visibilitychange", visibility);
        root.rwRepaint = () => { Array.from(grid.children).forEach((slot, i) => renderDeckCard(i)); updateRingNav(); paint(cv, list, sel, ringProgress, ringPhase, layoutAmount, barProgress); };
        root.disposeDeck = () => {
            flipRevision++;flipBusy=false;
            window.RWPriceHistory?.close();
            stopRing?.();
            observer.disconnect();
            document.removeEventListener("visibilitychange", visibility);
        };
        switchMode(mode);
    }

    function normalizeLogbookRows(rows) {
        return (rows || []).map(row => {
            const principal = Number(row.principalKRW || 0);
            const market = Number(row.marketValueKRW || 0);
            const target = Number(row.targetValueKRW || 0);
            const logbook = typeof row.logbook === "boolean"
                ? row.logbook
                : String(row.logbook ?? row.milestone ?? "FALSE").toUpperCase() === "TRUE";
            return {
                ...row,
                eventType: String(row.eventType || row.marker || "").trim().toUpperCase(),
                voyageState: String(row.voyageState || "").trim().toUpperCase(),
                trend: String(row.trend || "").trim().toUpperCase(),
                fx: Number.isFinite(Number(row.fx)) && Number(row.fx) > 0 ? Number(row.fx) : null,
                title: row.title || row.note || "Log Entry",
                message: row.message || row.memo || row.note || "",
                memo: row.message || row.memo || row.note || "",
                logbook,
                milestone: logbook,
                principalKRW: principal,
                marketValueKRW: market,
                targetValueKRW: target,
                planGap: Number.isFinite(Number(row.planGap)) ? Number(row.planGap) : null,
                dailyTrend: Number(row.dailyTrend || 0),
                returnPct: principal > 0 ? ((market / principal) - 1) * 100 : Number(row.returnPct || 0)
            };
        }).filter(row => row.date);
    }

    function renderOpenSeaLogbook() {
        const rows = (riverwatch.logbook || riverwatch.openSeaLogbook || []).slice();

        renderLogbookKpis(rows);
        renderLogbookChart(rows);
        renderVoyageTrackPeak();
        renderLogbookTimeline(rows);
    }

    function formatKRWK(value) {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return "-";
        return `${Math.round(amount / 1000).toLocaleString("en-US")}K`;
    }

    function renderLogbookKpis(rows) {
        const el = document.getElementById("logbookKpis");
        if (!el) return;

        const datedRows = normalizeLogbookRows(rows)
            .filter(row => row && row.date)
            .sort((a, b) => (parseDateSafe(a.date) || 0) - (parseDateSafe(b.date) || 0));
        const first = datedRows[0] || {};
        const latest = datedRows[datedRows.length - 1] || {};
        const voyageStart = formatDisplayDate(first.date) || "-";
        const latestDate = formatDisplayDate(latest.date) || "-";
        const targetArrival = formatDisplayDate((riverwatch.manualConfig || {}).targetDate) || "-";
        const phase = String(riverwatch.calc.voyagePhase || "-").replace(/_/g, " ");
        const currentStatus = `${formatKRWK(latest.marketValueKRW)} / ${formatKRWK(latest.targetValueKRW)} / ${formatSignedPercent2(latest.planGap)}`;

        el.innerHTML = `
            <div><span>Voyage Phase</span><b>${phase}</b></div>
            <div class="current-status-kpi"><span class="label-with-meta">Current Status <small class="label-meta">(${latestDate})</small></span><b>${currentStatus}</b></div>
            <div><span>Voyage Start</span><b>${voyageStart}</b></div>
            <div><span>Target Arrival</span><b>${targetArrival}</b></div>
        `;
    }

    function formatDisplayDate(value) {
        const date = parseDateSafe(value);
        if (!date) return "";
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}.${m}.${d}`;
    }

    function formatDayCount(value, fallback = '-') {
        const days = Number(value);
        if (!Number.isFinite(days)) return fallback;
        return `${Math.max(0, Math.round(days)).toLocaleString("en-US")} days`;
    }

    function formatSignedDayDelta(value) {
        const days = Number(value);
        if (!Number.isFinite(days)) return '-';
        const rounded = Math.round(days);
        if (rounded === 0) return '(0d)';
        return `(${rounded > 0 ? '+' : '-'}${Math.abs(rounded).toLocaleString("en-US")}d)`;
    }

    function formatVoyageTimeReadout(primary, secondary) {
        const safePrimary = primary || '-';
        const safeSecondary = secondary || '-';
        return `<i class="voyage-time-primary">${safePrimary}</i><i class="voyage-time-secondary">(${safeSecondary})</i>`;
    }

    function formatSignedPercent2(value) {
        const amount = Number(value);
        if (!Number.isFinite(amount)) return "-";
        const sign = amount > 0 ? "+" : "";
        return `${sign}${amount.toFixed(2)}%`;
    }

    function gapToneClass(value) {
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount === 0) return "gap-neutral";
        return amount > 0 ? "gap-positive" : "gap-negative";
    }

    function formatFX(value) {
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount <= 0) return "-";
        return Math.round(amount).toLocaleString("en-US");
    }

    function snapshotMetricsHTML(market, plan, gap, fx) {
        return `
            <span class="snapshot-metric snapshot-market"><i>Market</i><b>${formatKRWM(market)}</b></span>
            <span class="snapshot-metric snapshot-plan"><i>Plan</i><b>${formatKRWM(plan)}</b></span>
            <span class="snapshot-metric snapshot-gap"><i>Gap</i><b class="${gapToneClass(gap)}">${formatSignedPercent2(gap)}</b></span>
            <span class="snapshot-metric snapshot-fx"><i>FX</i><b>${formatFX(fx)}</b></span>
        `;
    }

    function renderVoyageTrackPeak() {
        const el = document.getElementById("voyageTrackPeak");
        if (!el) return;
        const peak = riverwatch.marketPeak || {};
        const market = Number(peak.marketValueKRW);
        const gap = Number(peak.planGap);
        const fx = Number(peak.fx);
        const date = formatDisplayDate(peak.date) || String(peak.date || "-");
        if (!Number.isFinite(market) && !peak.date && !Number.isFinite(gap)) {
            el.innerHTML = `<div class="voyage-peak-unavailable">MARKET PEAK unavailable</div>`;
            return;
        }
        el.innerHTML = `
            <div class="voyage-peak-cell voyage-peak-brand">
                <span class="voyage-peak-title"><strong><span>MARKET</span><span>PEAK</span></strong></span>
            </div>
            <span class="voyage-peak-cell voyage-peak-field peak-market"><i>Peak</i><b>${formatKRWM(market)}</b></span>
            <span class="voyage-peak-cell voyage-peak-field peak-date"><i>Date</i><b>${date}</b></span>
            <span class="voyage-peak-cell voyage-peak-field peak-fx"><i>FX</i><b>${formatFX(fx)}</b></span>
            <span class="voyage-peak-cell voyage-peak-field peak-gap"><i>Gap</i><b class="${gapToneClass(gap)}">${formatSignedPercent2(gap)}</b></span>
        `;
    }

    function renderLogbookChart(source) {
        const el = document.getElementById("logbookChart");
        if (!el) return;
        el.disposeRadar?.();
        const daily = new Map();
        for (const row of normalizeLogbookRows(source)) {
            const key = getLogbookDateKey(row.date);
            if (!key || !Number.isFinite(Date.parse(key))) continue;
            daily.set(key, [
                key,
                row.marketValueKRW,
                row.targetValueKRW || calculateLogbookTargetValue(row.date, source),
                row.principalKRW,
                row.fx,
                String(row.refuelType || "")
                    .trim()
                    .toUpperCase(),
            ]);
        }
        const data = Array.from(daily.values()).sort((a, b) => a[0].localeCompare(b[0]));
        if (!data.length) {
            el.innerHTML = '<div class="empty-state">No logbook entries yet.</div>';
            return;
        }
        el.innerHTML = `<style>
    #logbookChart .rw-radar{max-width:540px;margin:auto;background:#061524;color:#d4e9ed;border-radius:14px;padding:8px}
    #logbookChart .rw-radar div{display:flex;gap:4px}
    #logbookChart .rw-radar button{flex:1;min-width:0;border:0;background:#153747;color:#cae8e6;border-radius:7px;padding:10px 0;font-size:12px;cursor:pointer}
    #logbookChart .rw-radar button.on{background:#51e0ff;color:#061524}
    #logbookChart .rw-radar canvas{width:100%;height:auto;display:block;touch-action:pan-y pinch-zoom;user-select:none;-webkit-user-select:none}
    @media (max-width: 820px), (pointer: coarse) {
        #logbookPage #openSeaTimeline{max-height:none;overflow:visible;padding-right:0;overflow-wrap:anywhere}
        }
    #logbookChart .rw-radar canvas+div{margin-top:8px}
    </style><section class="rw-radar"><div>${["1M", "3M", "6M", "1Y", "3Y", "ALL"].map((label, j) => '<button type="button" data-range class="' + (j === 1 ? "on" : "") + '">' + label + "</button>").join("")}</div>
    <canvas width="760" height="752" role="img" aria-label="Voyage Track · Market, Plan, Principal, FX"></canvas>
    <div><button type="button" data-latest>Back to Latest</button><button type="button" data-motion></button></div></section>`;
        const labels = ["Market", "Plan", "Principal", "FX"],
            colors = ["#51e0ff", "#ffc57d", "#a8b5cb", "#b59aff"],
            num = (n) => Math.round(n).toLocaleString("en-US");
        const seriesKey = "riverwatch.logbook.visibleSeries";
        let savedSeries = el.radarSeries;
        try {
            savedSeries ??= JSON.parse(window.localStorage.getItem(seriesKey));
        } catch {
            // Storage may be unavailable or contain invalid JSON.
        }
        const visible = labels.map((label) => savedSeries?.[label] !== false);
        let rows = [],
            pick = 0;
        let time = 0,
            angle = 0;
        function range(m) {
            const d = new Date(data.at(-1)[0]),
                day = d.getUTCDate();
            d.setUTCDate(1);
            d.setUTCMonth(d.getUTCMonth() - [1, 3, 6, 12, 36, 0][m]);
            d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
            rows = m === 5 ? data : data.filter((r) => Date.parse(r[0]) >= +d);
            pick = rows.length - 1;
        }
        const rangeKey="riverwatch.logbook.chartPeriod.v1";
        const rangeLabels=["1M","3M","6M","1Y","3Y","ALL"];
        let savedRange=el.radarRange;
        try{savedRange??=window.localStorage.getItem(rangeKey);}catch{}
        const selectedRange=rangeLabels.includes(savedRange)?rangeLabels.indexOf(savedRange):1;
        range(selectedRange);
        el.querySelectorAll("[data-range]").forEach((b,j)=>{
            b.classList.toggle("on",j===selectedRange);
            b.setAttribute("aria-pressed",String(j===selectedRange));
        });
        const fxShown=()=>visible[3]&&rows.some(r=>Number.isFinite(r[4])&&r[4]>0);
        const headerTrim=40;
        function paint(canvas) {
            let c = canvas.getContext("2d"),
                mint = "#51e0ff",
                col = [mint, ...colors.slice(1)],
                bg = "#061524",
                r = rows[pick],
                N = rows.length - 1;
            const totalHeight=416-headerTrim+(fxShown()?50:0);
            if(canvas.height!==totalHeight*2)canvas.height=totalHeight*2;
            c.setTransform(2, 0, 0, 2, 0, 0);
            function box(x, y, w, h, f) {
                c.fillStyle = f;
                c.fillRect(x, y, w, h);
            }
            function txt(s, x, y, size, color = "#8ca1b8", align = "left", weight = 500) {
                c.font = weight + " " + size + 'px "DejaVu Sans",Arial,sans-serif';
                c.textAlign = align;
                c.fillStyle = color;
                c.fillText(typeof rwTranslate === "function" ? rwTranslate(s) : s, x, y);
            }
            function line(pts, color, width = 1, dash = [], fill = null) {
                c.beginPath();
                pts.forEach(([x, y]) => c.lineTo(x, y));
                if (fill) {
                    c.fillStyle = fill;
                    c.fill();
                }
                c.setLineDash(dash);
                c.lineWidth = width;
                c.strokeStyle = color;
                c.stroke();
                c.setLineDash([]);
            }
            function dot(x, y, a, f) {
                c.beginPath();
                c.arc(x, y, a, 0, 7);
                c.fillStyle = f;
                c.fill();
            }
            const substrate = c.createRadialGradient(192, 175, 25, 192, 175, 300);
            substrate.addColorStop(0, "#103043");
            substrate.addColorStop(0.66, "#081b2b");
            substrate.addColorStop(1, "#051322");
            box(0, 0, 380, totalHeight, substrate);
            txt("VOYAGE TRACK", 16, 26, 13, mint, "left", 700);
            let gap = (r[1] / r[2] - 1) * 100;
            if (r[2]) {
                const tone=gap<0?"#ffc57d":mint;
                const plan=typeof rwTranslate==="function"?rwTranslate("Plan"):"Plan";
                const label=plan+"  "+(gap>0?"+":"")+gap.toFixed(2)+"%";
                c.save();
                c.font='700 12px "DejaVu Sans",Arial,sans-serif';
                const badgeWidth=Math.ceil(c.measureText(label).width)+16;
                c.beginPath();c.roundRect(364-badgeWidth,8,badgeWidth,24,6);
                c.fillStyle=tone+"10";c.fill();
                c.strokeStyle=tone+"b0";c.lineWidth=.85;c.stroke();
                c.restore();
                txt(label,356,24,12,tone,"right",700);
            }
            // Remove only the unused header height; preserve the exact plot dimensions and axis geometry.
            c.save();
            c.translate(0,-headerTrim);
            // Main chart geometry fixed at the former expanded size. FX adds its own height below.
            const showFx=fxShown(), extra=50,cy=175+extra/2,footer=showFx?50:0;
            drawEngineDisplayWindow(c,35,80,314,186+extra,mint,.25);
            rwDrawActiveScan(c,39,83,306,180+extra,time,mint);
            let dates = rows.map((a) => Date.parse(a[0])),
                X = (j) => (N === 0 ? 192 : 41 + ((dates[j] - dates[0]) / (dates[N] - dates[0])) * 302);
            let vals = rows.flatMap((a) => a.slice(1, 4)),
                step = Math.max(1, Math.ceil((Math.max(...vals) - Math.min(...vals)) / 4e6)) * 1e6,
                lo = Math.floor(Math.min(...vals) / step) * step,
                hi = lo + 5 * step,
                Y = (v) => 253+extra - ((148+extra) * (v - lo)) / (hi - lo);
            {
                c.save();
                c.beginPath();
                c.rect(41, 83, 302, 180+extra);
                c.clip();
                for (let rad = 25; rad < 210; rad += 25) {
                    c.beginPath();
                    c.arc(192, cy, rad, 0, 7);
                    c.strokeStyle = "#24465a";
                    c.lineWidth = 0.6;
                    c.stroke();
                }
                for (let j = 0; j < 12; j++)
                    line(
                        [
                            [192, cy],
                            [192 + 205 * Math.cos(j * 0.524), cy + 205 * Math.sin(j * 0.524)],
                        ],
                        "#234659",
                        0.6,
                    );
                angle = (time * Math.PI) / 4 - 1.1;
                function ray(a) {
                    return [192 + 192 * Math.cos(a), cy + 192 * Math.sin(a)];
                }
                for (let n = 0; n < 44; n++) {
                    let a = angle - n * 0.017;
                    line(
                        [[192, cy], ray(a), ray(a - 0.019)],
                        "transparent",
                        1,
                        [],
                        "rgba(81,224,255," + 0.155 * (1 - n / 44) ** 2 + ")",
                    );
                }
                line([[192, cy], ray(angle)], "#91f1ff9c", 1);
                dot(192, cy, 2.5, mint);
                c.restore();
            }
            txt("KRW M", 8, 87, 9);
            for (let j = 0; j <= 5; j++) {
                let v = lo + j * step,
                    y = Y(v);
                line(
                    [
                        [41, y],
                        [343, y],
                    ],
                    "#29404e",
                    0.7,
                    [3, 4],
                );
                txt(v / 1e6, 32, y + 3, 10, "#8198ae", "right");
            }
            if (N)
                for (let j = 0; j <= 3; j++) {
                    let x = 41 + (j * 302) / 3;
                    line(
                        [
                            [x, 101],
                            [x, 254+extra],
                        ],
                        "#213847",
                        0.6,
                    );
                    txt(
                        new Date(dates[0] + (j * (dates[N] - dates[0])) / 3)
                            .toISOString()
                            .slice(5, 10)
                            .replace("-", "."),
                        x,
                        277+extra,
                        10,
                    );
                }
            let points = (h) => rows.map((a, j) => [X(j), Y(a[h])]),
                market = points(1);
            if (visible[2]) line(points(3), col[2], 1.2);
            if (visible[1]) line(points(2), col[1], 1.4, [5, 4]);
            if (visible[0]) {
                c.shadowBlur = 9;
                c.shadowColor = mint + "8f";
                line(market, mint, 2);
                c.shadowBlur = 0;
                c.save();
                c.beginPath();
                c.moveTo(192, cy);
                c.arc(192, cy, 200+extra/2, angle - 0.21, angle + 0.018);
                c.closePath();
                c.clip();
                c.shadowBlur = 16;
                c.shadowColor = mint;
                line(market, "#edfbff", 3.2);
                c.restore();
                const peak = Math.max(...rows.map((b) => b[1]));
                let j = rows.findIndex((a) => a[1] === peak),
                    [xx, yy] = market[j];
                let side = xx > 242 ? -1 : 1;
                line(
                    [
                        [xx, yy],
                        [xx, yy - 19],
                    ],
                    mint,
                    1,
                );
                line(
                    [
                        [xx, yy - 19],
                        [xx + side * 9, yy - 16],
                        [xx, yy - 13],
                    ],
                    mint,
                    1,
                    [],
                    mint,
                );
                dot(xx, yy, 3, mint);
                txt(
                    "HIGH " + (rows[j][1] / 1e6).toFixed(2),
                    xx + side * 14,
                    yy - 12,
                    10,
                    mint,
                    side === 1 ? "left" : "right",
                );
                rows.forEach((a, j) => {
                    if (!["REFUEL", "EXTRA_REFUEL"].includes(a[5])) return;
                    let [x, y] = market[j];
                    dot(x, y, 4.2, bg);
                    dot(x, y, 2.7, a[5] === "REFUEL" ? "#ffbf69" : "#ef9dff");
                });
                let [x, y] = market[pick];
                let [tx, ty] = market[N],
                    q = (time / 2) % 1;
                c.save();c.beginPath();c.rect(38,83,308,180+extra);c.clip();
                c.beginPath();
                c.arc(tx, ty, 5 + q * 15, 0, 7);
                c.lineWidth = 1.5;
                c.strokeStyle = "rgba(81,224,255," + 0.86 * (1 - q) + ")";
                c.stroke();
                dot(tx, ty, 4, mint);
                c.restore();
                line(
                    [
                        [x, 100],
                        [x, 253+extra],
                    ],
                    mint + "70",
                    1,
                    [2, 3],
                );
                dot(x, y, 9, mint + "29");
                dot(x, y, 4, mint);
                dot(x, y, 1.9, "white");
            }
            let fx = rows.map((a) => a[4]).filter(v=>Number.isFinite(v)&&v>0),
                min = Math.floor(Math.min(...fx) / 10) * 10,
                max = Math.ceil(Math.max(...fx) / 10) * 10;
            if (max === min) max += 10;
            if (showFx) {
                drawEngineDisplayWindow(c,35,335,314,47,col[3],.25);
                rwDrawActiveScan(c,39,338,306,41,time+.6,col[3]);
                if(N)for(let j=0;j<=3;j++){
                    const x=41+j*302/3;line([[x,338],[x,379]],"#43546c75",.6,[2,3]);
                }
                if(visible[0])line([[X(pick),338],[X(pick),379]],mint+"50",.8,[2,3]);
                txt("FX", 9, 362, 10, col[3]);
                line(
                    rows.map((a, j) => [X(j), 375 - (34 * (a[4] - min)) / (max - min)]).filter((p, j) => rows[j][4]),
                    col[3],
                    1.2,
                );
                txt(max, 348, 347, 9);
                txt(min, 348, 377, 9);
            }
            for (let j = 0; j < 4; j++) {
                let x = 14 + j * 92;
                dot(x + 3, 350+footer, 3, visible[j] ? col[j] : "#35404d");
                txt(labels[j], x + 11, 354+footer, 11, visible[j] ? col[j] : "#70818e");
                txt(j < 3 ? (r[j + 1] / 1e6).toFixed(2) + "M" : r[4]?.toFixed(2) || "—", x, 374+footer, 12, "#e0eaf3");
            }
            box(14, 385+footer, 352, 1, "#203545");
            {
                dot(18, 401+footer, 3, "#ffc57d");
                txt("Refuel", 26, 405+footer, 10);
                dot(87, 401+footer, 3, "#ef9dff");
                txt("Extra Refuel", 95, 405+footer, 10);
            }
            txt(
                pick===N ? rows[0][0].replaceAll("-", ".") + " – " + rows[N][0].replaceAll("-", ".") : r[0].replaceAll("-", "."),
                364,
                405+footer,
                10,
                "#91aabd",
                "right",
            );
            c.restore();
        }

        const cv = el.querySelector("canvas"),
            motion = el.querySelector("[data-motion]");
        // Keep vertical gestures native. Commit taps only after the finger lifts.
        const legendAt = (x, y) => y+headerTrim > 336+(fxShown()?50:0) && y+headerTrim < 383+(fxShown()?50:0)
            ? Math.max(0, Math.min(3, Math.floor((x - 9) / 92))) : -1;
        const inPlot = (x, y) => x >= 35 && x <= 349 &&
            ((y+headerTrim >= 83 && y+headerTrim <= 313) || (fxShown() && y+headerTrim >= 335 && y+headerTrim <= 379));

        function selectDate(x) {
            const first = Date.parse(rows[0][0]);
            const fraction = Math.max(0, Math.min(1, (x - 41) / 302));
            const target = first + fraction * (Date.parse(rows.at(-1)[0]) - first);
            const next = rows.reduce(
                (p, r, j) => Math.abs(Date.parse(r[0]) - target) < Math.abs(Date.parse(rows[p][0]) - target) ? j : p,
                0,
            );
            if (next === pick) return;
            pick = next;
            refresh();
        }

        function toggleSeries(h) {
            visible[h] = !visible[h];
            el.radarSeries = Object.fromEntries(labels.map((label, i) => [label, visible[i]]));
            try {
                window.localStorage.setItem(seriesKey, JSON.stringify(el.radarSeries));
            } catch {
                // Retain the selection in memory when storage is blocked.
            }
            refresh();
        }

        let gesture = null;
        function cancelGesture() {
            if (gesture?.dragging && pick !== gesture.initialPick) {
                pick = gesture.initialPick;
                refresh();
            }
            gesture = null;
        }
        cv.onpointerdown = (e) => {
            if (!e.isPrimary || e.button !== 0) {
                cancelGesture();
                return;
            }
            const rect = cv.getBoundingClientRect();
            const scale = 380 / rect.width;
            const x = (e.clientX - rect.left) * scale;
            const y = (e.clientY - rect.top) * scale;
            const legend = legendAt(x, y);
            if (legend < 0 && !inPlot(x, y)) return;
            gesture = { id: e.pointerId, x, y, scale, legend, startX: e.clientX, startY: e.clientY,
                startTime: e.timeStamp, initialPick: pick, dragging: false };
            cv.setPointerCapture(e.pointerId);
        };
        cv.onpointermove = (e) => {
            const g = gesture;
            if (!g || e.pointerId !== g.id) return;
            const dx = e.clientX - g.startX;
            const dy = e.clientY - g.startY;
            if (!g.dragging) {
                if (Math.hypot(dx, dy) < 9) return;
                if (g.legend >= 0 || Math.abs(dx) < 1.6 * Math.abs(dy)) {
                    gesture = null;
                    return;
                }
                g.dragging = true;
            }
            selectDate(g.x + dx * g.scale);
        };
        cv.onpointerup = (e) => {
            const g = gesture;
            if (!g || e.pointerId !== g.id) return;
            gesture = null;
            const dx = e.clientX - g.startX;
            const dy = e.clientY - g.startY;
            const x = g.x + dx * g.scale;
            const y = g.y + dy * g.scale;
            if (g.dragging) return selectDate(x);
            if (Math.hypot(dx, dy) >= 9 || e.timeStamp - g.startTime > 400) return;
            if (g.legend >= 0) {
                if (legendAt(x, y) === g.legend) toggleSeries(g.legend);
            } else if (inPlot(x, y)) selectDate(x);
        };
        cv.onpointercancel = cv.onlostpointercapture = (e) => {
            if (gesture?.id === e.pointerId) cancelGesture();
        };
        function refresh() {
            paint(cv);
            const row = rows[pick];
            // Exact values are retained for assistive technology without repeating the visible information.
            cv.setAttribute("aria-label",`Voyage Track, ${row[0]}. Market ₩${num(row[1])}, Plan ₩${num(row[2])}, Principal ₩${num(row[3])}, FX ${row[4]??"—"}`);
        }
        let buttons = [...el.querySelectorAll("[data-range]")];
        buttons.forEach(
            (b, j) =>
                (b.onclick = () => {
                    range(j);
                    el.radarRange=rangeLabels[j];
                    try{window.localStorage.setItem(rangeKey,el.radarRange);}catch{}
                    buttons.forEach(z=>{
                        z.classList.toggle("on",z===b);
                        z.setAttribute("aria-pressed",String(z===b));
                    });
                    refresh();
                }),
        );
        el.querySelector("[data-latest]").onclick = () => {
            pick = rows.length - 1;
            refresh();
        };
        const scanKey = "riverwatch.logbook.radarPlaying";
        let active = el.radarPlaying ?? true;
        try {
            const saved = window.localStorage.getItem(scanKey);
            if (saved !== null) active = saved !== "false";
        } catch {
            // Keep the in-page preference when device storage is blocked.
        }
        let last = 0, id;
        function loop(now) {
            if (now - last >= 40) {
                time += Math.min(0.08, (now - last) / 1000);
                last = now;
                paint(cv);
            }
            id = requestAnimationFrame(loop);
        }
        function sync() {
            cancelAnimationFrame(id);
            motion.textContent = active ? "Pause Scan" : "Play Scan";
            motion.setAttribute("aria-pressed", String(active));
            if (active && onscreen && !document.hidden) id = requestAnimationFrame(loop);
        }
        let onscreen = false;
        const observer = new IntersectionObserver((entries) => {
            onscreen = entries[entries.length - 1].isIntersecting;
            sync();
        });
        observer.observe(cv);
        motion.onclick = () => {
            active = !active;
            el.radarPlaying = active;
            try {
                window.localStorage.setItem(scanKey, String(active));
            } catch {
                // The button still works for this page.
            }
            sync();
        };
        document.addEventListener("visibilitychange", sync);
        el.rwRepaint = () => refresh();
        el.disposeRadar = () => {
            observer.disconnect();
            cancelAnimationFrame(id);
            document.removeEventListener("visibilitychange", sync);
        };
        refresh();
        sync();
    }

    function calculateLogbookTargetValue(dateText, rows) {
        const target = Number((riverwatch.manualConfig || {}).openSeaTargetKRW || riverwatch.calc.openSeaTarget || 0);
        if (!target) return 0;

        const firstRow = (rows || []).find(row => row && row.date);
        const startValue = Number(firstRow?.principalKRW || firstRow?.marketValueKRW || 0);
        const startDate = parseDateSafe(firstRow?.date);
        const currentDate = parseDateSafe(dateText);
        const endDate = parseDateSafe((riverwatch.manualConfig || {}).targetDate);

        if (!startDate || !currentDate || !endDate || endDate <= startDate) return target;

        const progress = Math.max(0, Math.min(1, (currentDate - startDate) / (endDate - startDate)));
        return startValue + (target - startValue) * progress;
    }

    function parseDateSafe(value) {
        if (!value) return null;
        const normalized = String(value).trim().replace(/\./g, "-");
        const d = new Date(normalized);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    function renderLogbookTimeline(rows) {
        const el = document.getElementById("openSeaTimeline");
        if (!el) return;

        // Only checked Logbook rows are paginated; the radar still receives all dated rows.
        const timelineRows = normalizeLogbookRows(rows)
            .filter(row => row.logbook === true)
            .map(row => ({
                ...row,
                targetValueKRW: Number(row.targetValueKRW || 0) || calculateLogbookTargetValue(row.date, rows)
            }))
            .sort((a, b) => (parseDateSafe(b.date) || 0) - (parseDateSafe(a.date) || 0));

        const total = timelineRows.length, size = 3;
        const pages = Math.max(1, Math.ceil(total / size));
        let page = Math.min(pages - 1, Math.max(0, Math.floor(Number(el.rwLogPage) || 0)));
        const heading = el.closest(".logbook-timeline-card")?.querySelector(".label");
        if (heading) {
            let count = heading.querySelector(".rw-log-total");
            if (!count) {
                count = document.createElement("span");
                count.className = "rw-log-total";
                heading.append(count);
            }
            count.textContent = total + (total === 1 ? " log" : " logs");
        }
        el.classList.add("rw-paged-log");
        if (!total) {
            el.rwLogPage = 0;
            el.innerHTML = '<div class="empty-state">No logbook entries yet.</div>';
            return;
        }

        // Sheet-supplied notes are text, not markup. All monetary data are displayed using the existing formatters.
        const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[char]);
        const renderRow = row => {
            const market = Number(row.marketValueKRW || 0);
            const planned = Number(row.targetValueKRW || 0);
            const planGap = Number(row.planGap);
            const stateClass = String(row.voyageState || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
            const trendClass = String(row.trend || "").toLowerCase().replace(/_/g, "-").replace(/[^a-z0-9-]/g, "");
            const tone = rwHudStates[row.voyageState]?.color || "#92a5b7";
            return `
                <article class="timeline-entry" style="--rw-log-tone:${tone}">
                    <span class="timeline-dot" aria-hidden="true"></span>
                    <div class="timeline-entry-body">
                        <div class="rw-log-heading">
                            <div class="timeline-date">${escape(row.date || "-")}</div>
                            <div class="timeline-meta">${escape(row.eventType || "LOG")}</div>
                        </div>
                        <div class="timeline-title">${escape(row.title || "Log Entry")}</div>
                        <div class="timeline-status-group">
                            ${row.voyageState ? `<div class="timeline-voyage-state state-${stateClass}">${escape(row.voyageState)}</div>` : ""}
                            ${row.trend ? `<div class="timeline-trend trend-${trendClass}">${escape(row.trend.replace(/_/g, " "))}</div>` : ""}
                        </div>
                        <div class="timeline-metric-line snapshot-metrics">
                            ${snapshotMetricsHTML(market, planned, planGap, row.fx)}
                        </div>
                        <div class="timeline-note">${escape(row.message || row.memo || "-")}</div>
                    </div>
                </article>`;
        };
        const pager = position => `
            <nav class="rw-log-pager" data-log-pager="${position}" aria-label="Voyage Log ${position} pagination">
                <button type="button" data-log-dir="-1">‹ Newer</button>
                <span class="rw-log-page-status"${position === "top" ? ' aria-live="polite" aria-atomic="true"' : ''}>
                    <strong></strong><span></span>
                </span>
                <button type="button" data-log-dir="1">Older ›</button>
            </nav>`;
        el.innerHTML = pager("top") + '<div class="rw-log-list"></div>' + pager("bottom");
        const list = el.querySelector(".rw-log-list");
        const pagers = [...el.querySelectorAll(".rw-log-pager")];
        function renderPage() {
            el.rwLogPage = page;
            const start = page * size, end = Math.min(total, start + size);
            list.innerHTML = timelineRows.slice(start, end).map(renderRow).join("");
            pagers.forEach(nav => {
                nav.querySelector("strong").textContent = (page + 1) + " / " + pages;
                nav.querySelector(".rw-log-page-status > span").textContent = (start + 1) + "–" + end + " of " + total;
                nav.querySelector('[data-log-dir="-1"]').disabled = page === 0;
                nav.querySelector('[data-log-dir="1"]').disabled = page >= pages - 1;
            });
        }
        pagers.forEach(nav => nav.querySelectorAll("[data-log-dir]").forEach(button => {
            button.onclick = event => {
                const next = Math.min(pages - 1, Math.max(0, page + Number(button.dataset.logDir)));
                if (next === page) return;
                page = next;
                renderPage();
                if (nav.dataset.logPager === "bottom") {
                    const target = heading || el;
                    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
                    target.scrollIntoView({block: "start", behavior: reduce ? "auto" : "smooth"});
                    if (event.detail === 0) {
                        let focus = pagers[0].querySelector('[data-log-dir="' + button.dataset.logDir + '"]');
                        if (focus.disabled) focus = pagers[0].querySelector("[data-log-dir]:not(:disabled)");
                        focus?.focus({preventScroll: true});
                    }
                } else if (event.detail === 0 && button.disabled) {
                    nav.querySelector("[data-log-dir]:not(:disabled)")?.focus({preventScroll: true});
                }
            };
        }));
        renderPage();
    }

    function setText(id, value) {
        const el = document.getElementById(id);
        if (el) el.innerText = value;
    }

    function setHTML(id, value) {
        const el = document.getElementById(id);
        if (el) el.innerHTML = value;
    }


    /* ==========================================================================
       CAB-018 Health Status Threshold Tables / RC2g
       - Centralized health status labels and score thresholds.
       - Edit these tables to tune score bands or wording.
       ========================================================================== */

    const HEALTH_STATUS_TABLES = {
        voyage: [
            { min: 90, label: "ON COURSE" },
            { min: 75, label: "STABLE COURSE" },
            { min: 60, label: "DRIFTING" },
            { min: 40, label: "COURSE CORRECTION" },
            { min: 0,  label: "LOST COURSE" }
        ],
        river: [
            { min: 90, label: "TAILWIND" },
            { min: 80, label: "CALM" },
            { min: 70, label: "HEADWIND" },
            { min: 55, label: "ROUGH" },
            { min: 0,  label: "STORM" }
        ],
        boat: [
            { min: 90, label: "OPTIMALLY TRIMMED" },
            { min: 75, label: "PROPERLY TRIMMED" },
            { min: 60, label: "NEEDS ADJUSTMENT" },
            { min: 40, label: "POORLY TRIMMED" },
            { min: 0,  label: "REBALANCING REQUIRED" }
        ]
    };

    function getStatusFromTable(score, tableKey) {
        if (!Number.isFinite(score)) return "DATA N/A";
        const value = score;
        const table = HEALTH_STATUS_TABLES[tableKey] || [];
        const matched = table.find(item => value >= item.min);
        return matched ? matched.label : "-";
    }

    function getHealthStatus(score) {
        return getStatusFromTable(score, "voyage");
    }

    function getRiverStatus(score) {
        if (!Number.isFinite(score)) return "PENDING";
        return getStatusFromTable(score, "river");
    }

    function getRiverEnvironmentLabel(score) {
        if (!Number.isFinite(score)) return "";
        if (score >= 90) return "HIGHLY FAVORABLE";
        if (score >= 80) return "FAVORABLE";
        if (score >= 70) return "CHALLENGING";
        if (score >= 55) return "UNFAVORABLE";
        return "HIGHLY UNFAVORABLE";
    }

    function getBoatStatus(score) {
        return getStatusFromTable(score, "boat");
    }

    function getControlRule(controlType) {
        const type = String(controlType || "MIN").trim().toUpperCase();
        const fallback = type === "MAX"
            ? { controlType: "MAX", evaluationMode: "UPPER_ONLY", satThreshold: 1, buildThreshold: 5, satStatus: "SAT", buildStatus: "BUILD", rebalanceStatus: "REBALANCE" }
            : { controlType: "MIN", evaluationMode: "ABS", satThreshold: 1, buildThreshold: 5, satStatus: "SAT", buildStatus: "BUILD", rebalanceStatus: "REBALANCE" };

        return {
            ...fallback,
            ...((riverwatch.controlRules || {})[type] || {})
        };
    }

    function evaluateAllocationRule(item) {
        const current = Number(item?.current ?? 0);
        const target = Number(item?.target ?? 0);
        const controlType = String(item?.controlType || "MIN").trim().toUpperCase();
        const rule = getControlRule(controlType);
        const rawDelta = current - target;
        const evaluationMode = String(rule.evaluationMode || "ABS").trim().toUpperCase();

        let deviation;
        if (evaluationMode === "UPPER_ONLY") {
            deviation = Math.max(rawDelta, 0);
        } else if (evaluationMode === "LOWER_ONLY") {
            deviation = Math.max(-rawDelta, 0);
        } else {
            deviation = Math.abs(rawDelta);
        }

        const satThreshold = Math.max(0, Number(rule.satThreshold ?? 1));
        const buildThreshold = Math.max(satThreshold, Number(rule.buildThreshold ?? 5));

        if (deviation < satThreshold) {
            return { status: String(rule.satStatus || "SAT"), className: "on-target", deviation, rawDelta, rule };
        }
        if (deviation <= buildThreshold) {
            return { status: String(rule.buildStatus || "BUILD"), className: "building", deviation, rawDelta, rule };
        }
        return { status: String(rule.rebalanceStatus || "REBALANCE"), className: "over", deviation, rawDelta, rule };
    }

    function getDoctrineRule(item) {
        const current = Number(item?.current ?? 0);
        const limit = Number(item?.target ?? 0);
        const controlType = String(item?.controlType || "MIN").toUpperCase();
        const result = evaluateAllocationRule(item);

        return {
            limit,
            limitLabel: controlType === "MAX" ? "Cap" : "Target",
            deltaLabel: result.rawDelta >= 0 ? "Excess" : "Gap",
            label: result.status,
            className: result.className,
            deviation: result.deviation
        };
    }

    function getAllocationStatusForItem(item) {
        const result = evaluateAllocationRule(item);
        return { label: result.status, className: result.className };
    }

    function getAllocationStatus(delta) {
        const result = evaluateAllocationRule({ current: Number(delta || 0), target: 0, controlType: "MIN" });
        return { label: result.status, className: result.className };
    }

    function formatRemainingTime(years) {
        if (typeof years !== "number" || Number.isNaN(years)) return "-";
        const totalMonths = Math.max(0, Math.ceil(years * 12));
        const y = Math.floor(totalMonths / 12);
        const m = totalMonths % 12;
        return `${y}y ${m}m`;
    }

    function formatKRWM(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return formatInteger(value / 1000000) + "M";
    }

    function formatKRWValueM(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return `KRW ${formatInteger(value / 1000000)}M`;
    }

    function formatTargetGapKRWM(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        const roundedM = Math.round(Math.abs(value) / 1000000);
        if (roundedM === 0) return "KRW 0M";
        const direction = value > 0 ? "▲" : "▼";
        return `${direction} KRW ${roundedM.toLocaleString("ko-KR")}M`;
    }

    function formatTargetGapKRWHTML(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        const roundedM = Math.round(Math.abs(value) / 1000000);
        if (roundedM === 0) return "KRW 0M";
        const isPositive = value > 0;
        const direction = isPositive ? "▲" : "▼";
        const tone = isPositive ? "gap-up" : "gap-down";
        return `<span class="target-gap-direction ${tone}">${direction}</span> KRW ${roundedM.toLocaleString("ko-KR")}M`;
    }

    function metricScoreHTML(score) {
        const text = score === null || score === undefined || score === '' || !Number.isFinite(Number(score))
            ? '-'
            : Math.round(Number(score));
        return `<small class="metric-score">(${text})</small>`;
    }

    function setMetricStatusHTML(id, label, score, stateClass = '') {
        const el = document.getElementById(id);
        if (!el) return;
        el.className = `metric-value${stateClass ? ` ${stateClass}` : ''}`;
        el.innerHTML = `${label} ${metricScoreHTML(score)}`;
    }

    function formatKRWB(value) {
        // Backward-compatible alias. RiverWatch CAB-005.2.4 uses M units for visibility.
        return formatKRWM(value);
    }

    function formatSignedKRWM(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        const amountM = value / 1000000;
        const roundedM = Math.round(amountM);
        const sign = roundedM > 0 ? "+" : "";
        return `${sign}${roundedM.toLocaleString("ko-KR")}M`;
    }

    function formatNumber(value, maximumFractionDigits = 2) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return value.toLocaleString("ko-KR", {
            minimumFractionDigits: 0,
            maximumFractionDigits
        });
    }

    function formatFixedNumber(value, fractionDigits = 2) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return value.toLocaleString("ko-KR", {
            minimumFractionDigits: fractionDigits,
            maximumFractionDigits: fractionDigits
        });
    }

    function formatSignedFixed(value, digits = 1, showPlusForZero = false) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        const sign = value > 0 || (showPlusForZero && Object.is(value, 0)) ? "+" : "";
        return sign + formatFixedNumber(value, digits);
    }

    function formatInteger(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return Math.round(value).toLocaleString("ko-KR");
    }

    function formatPercentValue(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return formatNumber(value, 1) + "%";
    }

    function formatEffectiveCAGR(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return (value * 100).toFixed(2) + "%";
    }

    function formatSigned(value, digits = 1) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return (value > 0 ? "+" : "") + formatNumber(value, digits);
    }

    function scoreText(value) {
        if (typeof value !== "number" || Number.isNaN(value)) return "-";
        return Math.round(value);
    }

    function formatKRWMonthly(value) {
        if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
        const n = Number(value);
        if (n <= 0) return "0 KRW";
        if (n >= 1000000) return formatNumber(n / 1000000, 1) + "M KRW";
        return formatInteger(n) + " KRW";
    }

    function formatCAGRValue(value) {
        if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
        const n = Number(value);
        if (n <= 0) return "0.0%";
        return (n * 100).toFixed(1) + "%";
    }

    function formatTicker(ticker) {
        return ticker === "INDIVIDUAL" ? "INDIVIDUAL STOCKS" : ticker;
    }

    function initRiverWatchControls() {
        if (!document.getElementById("rwControlStyles")) {
            const style = document.createElement("style");
            style.id = "rwControlStyles";
            style.textContent = `
/* RiverWatch navigation and utility controls: coordinated with Health Matrix. */
#dashboard .app-nav{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:3px!important;align-items:stretch!important;justify-content:stretch!important;box-sizing:border-box!important;width:100%!important;max-width:none!important;padding:5px!important;margin:12px 0 14px!important;border-radius:14px!important;border:1px solid #29465a!important;background:#0a1a2a!important}
#dashboard .app-nav .nav-tab{position:relative;display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;gap:6px!important;box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:none!important;min-height:44px!important;margin:0!important;padding:8px 4px 10px!important;white-space:nowrap!important;font-size:clamp(10px,3vw,13px)!important;line-height:1.2!important;font-weight:700!important;letter-spacing:0!important;text-transform:none!important;color:#a9c0d0!important;border:1px solid transparent!important;border-radius:10px!important;background:transparent!important;box-shadow:none!important;cursor:pointer;touch-action:manipulation;transition:background .18s,color .18s,border-color .18s}
#dashboard .app-nav .nav-tab .nav-icon{display:inline-flex!important;width:17px!important;height:17px!important;flex:0 0 17px!important;align-items:center;justify-content:center;margin:0!important}
#dashboard .app-nav .nav-tab .nav-icon svg{display:block;width:100%!important;height:100%!important;fill:currentColor}
#dashboard .app-nav .nav-tab.active{color:#51e0ff!important;border-color:#396779!important;background:linear-gradient(180deg,#163749,#0d2637)!important}
#dashboard .app-nav .nav-tab.active:after{content:"";position:absolute;bottom:2px;left:50%;width:44%;max-width:65px;height:2px;border-radius:2px;background:#51e0ff;box-shadow:0 0 8px #51e0ff88;transform:translateX(-50%);pointer-events:none}
#dashboard .app-nav .nav-tab:hover:not(.active){color:#d2edf8!important;background:#102636!important}
#dashboard .app-nav .nav-tab:focus-visible,#dashboard .page-actions .utility-button:focus-visible,#healthMatrixToggle:focus-visible{outline:2px solid #51e0ff!important;outline-offset:2px}
#healthMatrixCard #healthMatrixToggle{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;box-sizing:border-box!important;width:100%!important;min-width:0!important;min-height:44px!important;margin:0 0 12px!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;color:#eafaff!important;box-shadow:none!important;text-align:left!important;cursor:pointer;touch-action:manipulation}
#healthMatrixCard #healthMatrixToggle .section-toggle-title{font-size:17px!important;font-weight:700!important;line-height:1.25!important;letter-spacing:0!important;text-transform:none!important;color:#eafaff!important;margin:0!important;min-width:0!important;white-space:normal!important}
#healthMatrixCard #healthMatrixToggle .section-toggle-hint{display:inline-flex!important;flex:none;align-items:center;justify-content:center;gap:11px;box-sizing:border-box;min-width:100px;min-height:36px;padding:7px 10px;border:1px solid #36556a!important;border-radius:10px;background:#102636!important;color:#51e0ff!important;font-size:12px!important;font-weight:700!important;line-height:1.15!important;letter-spacing:0!important;text-transform:none!important;white-space:nowrap!important;margin:0!important;transition:background .18s,border-color .18s}
#healthMatrixCard #healthMatrixToggle .section-toggle-hint:after{content:"";display:block;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translateY(-2px) rotate(45deg);transition:transform .18s}
#healthMatrixCard #healthMatrixToggle[aria-expanded="true"] .section-toggle-hint{background:#173c4c!important;border-color:#51e0ff!important}
#healthMatrixCard #healthMatrixToggle[aria-expanded="true"] .section-toggle-hint:after{transform:translateY(2px) rotate(225deg)}
#healthMatrixCard #healthMatrixToggle:hover .section-toggle-hint{border-color:#51e0ff!important}
#dashboard .page-actions{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;align-items:stretch!important;gap:8px!important;box-sizing:border-box;width:100%!important;max-width:560px!important;margin:18px auto 0!important;padding:12px 0 0!important;border-top:1px solid #29465a}
#dashboard .page-actions .utility-button{display:flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;box-sizing:border-box!important;width:100%!important;min-width:0!important;min-height:48px!important;height:auto!important;margin:0!important;padding:10px 5px!important;border:1px solid #36576b!important;border-radius:11px!important;background:linear-gradient(180deg,#102b3c,#0c1e2e)!important;color:#d2edf8!important;font-size:clamp(11px,3.2vw,13px)!important;font-weight:700!important;line-height:1.25!important;letter-spacing:0!important;text-transform:none!important;white-space:nowrap!important;box-shadow:none!important;cursor:pointer;touch-action:manipulation}
#dashboard .page-actions .utility-button:hover{border-color:#51e0ff!important;color:#51e0ff!important;background:#173c4c!important}
#dashboard .page-actions .rw-control-icon{display:block!important;position:relative;flex:0 0 20px;width:20px;height:20px;color:#51e0ff}
#dashboard .page-actions .rw-control-icon:before{content:"";display:block;position:absolute;inset:0;background:currentColor;clip-path:polygon(19% 50%,58% 11%,65% 18%,39% 45%,100% 45%,100% 55%,39% 55%,65% 82%,58% 89%)}
#dashboard .page-actions .rw-control-icon:after{content:"";position:absolute;inset:1px auto 1px 0;width:2px;background:currentColor;border-radius:1px}
#dashboard .page-actions .rw-control-icon.rw-to-top{transform:rotate(90deg)}
#healthMatrixDetail.rw-detail-console .voyage-time-step>#remainingTime,#healthMatrixDetail.rw-detail-console .voyage-time-step>#etaExtension{display:block!important;width:100%!important;align-self:stretch!important;text-align:right!important}
@media(max-width:360px){#dashboard .app-nav .nav-tab{gap:4px!important;padding-left:2px!important;padding-right:2px!important}#dashboard .app-nav .nav-tab .nav-icon{width:14px!important;height:14px!important;flex-basis:14px!important}#healthMatrixCard #healthMatrixToggle .section-toggle-title{font-size:16px!important}#dashboard .page-actions .utility-button{gap:6px!important}}
@media(prefers-reduced-motion:reduce){#dashboard .app-nav .nav-tab,#healthMatrixCard #healthMatrixToggle .section-toggle-hint,#healthMatrixCard #healthMatrixToggle .section-toggle-hint:after{transition:none!important}}
/* One visual system for all three RiverWatch pages. The header scene remains untouched. */
/* Legacy global button margin-top:30px belongs to the intro, not the card controls.
   Grid/flex gaps are the sole vertical spacing source for these dashboard buttons. */
#dashboard .app-page button{margin-top:0!important}
#dashboard .app-page .rw-grid>.rw-asset{margin:0!important;align-self:start!important}
#dashboard{--rw-page-inset:12px;--rw-card-gap:12px;--rw-card-row-gap:8px;--rw-card-inset:14px;--rw-card-top:8px;--rw-card-bottom:12px;--rw-panel-inset:12px;--rw-panel-top:8px;--rw-title-gap:8px;--rw-button-gap:8px;--rw-card-radius:16px;--rw-panel-radius:12px;--rw-chart-width:540px;--rw-surface:#0b1a2a;--rw-panel:#102638;--rw-border:#29465a;--rw-accent:#51e0ff;--rw-muted:#91aabd;--rw-ink:#eafaff;padding-inline:var(--rw-page-inset)!important}
@media(min-width:901px){#dashboard{--rw-page-inset:18px;--rw-card-gap:16px;--rw-card-row-gap:10px;--rw-card-inset:18px;--rw-card-top:10px;--rw-card-bottom:14px;--rw-panel-top:10px}}
#dashboard .app-page{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:var(--rw-card-row-gap) var(--rw-card-gap)!important;align-items:start!important;width:100%!important;max-width:100%!important;min-width:0!important;margin:0!important;padding:0!important}
#dashboard .app-page.hidden{display:none!important}
#dashboard .app-page>.card{box-sizing:border-box!important;grid-column:1/-1!important;min-width:0!important;width:100%!important;margin:0!important;padding:var(--rw-card-top) var(--rw-card-inset) var(--rw-card-bottom)!important;border:1px solid var(--rw-border)!important;border-radius:var(--rw-card-radius)!important;background:var(--rw-surface)!important;box-shadow:none!important}
#dashboard #logbookPage .logbook-chart-card+.logbook-timeline-card{margin-top:0!important}
#dashboard .app-page>.card>.label{display:block;font-size:17px!important;font-weight:700!important;line-height:1.25!important;letter-spacing:0!important;text-transform:none!important;color:var(--rw-ink)!important;margin:0 0 var(--rw-title-gap)!important}
#dashboard #dashboardPage .rw-bridge-console>.label{display:flex!important;padding-bottom:var(--rw-title-gap)!important;margin-bottom:var(--rw-title-gap)!important}
#dashboard #dashboardPage .rw-bridge-console .bridge-title{margin-bottom:var(--rw-title-gap)!important}
#dashboard #dashboardPage .rw-bridge-console #bridgeCaptainNote.rw-briefing-ready:before{top:31px!important;bottom:40px!important}
#dashboard #healthMatrixCard #healthMatrixToggle{margin-bottom:var(--rw-title-gap)!important}
#dashboard .app-nav{gap:var(--rw-button-gap)!important;margin:var(--rw-card-row-gap) 0!important;padding:5px!important}
#dashboard .app-nav .nav-tab:not(.active){background:var(--rw-panel)!important;border-color:var(--rw-border)!important}
#dashboard .page-actions{gap:var(--rw-button-gap)!important;margin-top:var(--rw-card-row-gap)!important}
#dashboard #healthMatrixSummary .rw-cluster{max-width:var(--rw-chart-width)!important;border-radius:var(--rw-panel-radius)!important}
#dashboard #healthMatrixDetail.rw-detail-console{gap:var(--rw-card-row-gap) var(--rw-card-gap)!important;margin-top:var(--rw-title-gap)!important}
#dashboard #healthMatrixDetail.rw-detail-console .health-card{padding:var(--rw-panel-top) var(--rw-panel-inset) var(--rw-panel-inset)!important;border-radius:var(--rw-panel-radius)!important}
#dashboard #healthMatrixDetail.rw-detail-console .voyage-flow{column-gap:12px!important}
#dashboard #dashboardPage .rw-bridge-console #bridgeCaptainNote,#dashboard #dashboardPage .rw-bridge-console .bridge-order{border-radius:var(--rw-panel-radius)!important;padding:var(--rw-panel-top) var(--rw-panel-inset) var(--rw-panel-inset)!important}
#dashboard #dashboardPage .rw-bridge-console #bridgeCaptainNote.rw-briefing-ready:before{left:28px!important}
#dashboard #healthMatrixDetail.rw-detail-console .rw-route-gap,#dashboard #healthMatrixDetail.rw-detail-console .voyage-time-step{padding:var(--rw-panel-top) var(--rw-panel-inset) var(--rw-panel-inset)!important}
#dashboard #boatyardPage .engine-power-hero>canvas{border:1px solid var(--rw-border);box-sizing:border-box!important;max-width:var(--rw-chart-width)!important;border-radius:var(--rw-panel-radius)!important}
#dashboard #boatyardPage #trimDeckList{max-width:var(--rw-chart-width)!important;margin:0 auto!important}
#dashboard #boatyardPage #trimDeckList .rw-tabs{gap:var(--rw-button-gap)!important;margin:0 0 var(--rw-title-gap)!important}
#dashboard #boatyardPage #trimDeckList .rw-grid{gap:var(--rw-card-row-gap) var(--rw-card-gap)!important}
#dashboard #boatyardPage #trimDeckList .rw-ring{border:1px solid var(--rw-border);box-sizing:border-box!important;border-radius:var(--rw-panel-radius)!important}
#dashboard #boatyardPage #trimDeckList .rw-grid{margin-top:var(--rw-title-gap)!important}
#dashboard #logbookPage #logbookChart{height:auto!important;max-height:none!important;min-height:0!important;width:100%!important;padding:0!important;margin:var(--rw-title-gap) 0!important;overflow:visible!important}
#dashboard #logbookPage #logbookChart .rw-radar{box-sizing:border-box;max-width:var(--rw-chart-width)!important;margin:0 auto!important;padding:0!important;border-radius:var(--rw-panel-radius)!important;background:transparent!important;color:var(--rw-ink)!important}
#dashboard #logbookPage #logbookChart .rw-radar>div{gap:var(--rw-button-gap)!important}
#dashboard #logbookPage #logbookChart .rw-radar>div:first-child{margin-bottom:var(--rw-title-gap)!important}
#dashboard #logbookPage #logbookChart .rw-radar>canvas{border:1px solid var(--rw-border);box-sizing:border-box!important;border-radius:var(--rw-panel-radius)!important}
#dashboard #logbookPage #logbookChart .rw-radar>canvas+div{margin-top:var(--rw-title-gap)!important}
#dashboard #logbookPage #voyageTrackLatest,#dashboard #logbookPage #voyageTrackPeak{max-width:var(--rw-chart-width)!important;box-sizing:border-box!important;margin-left:auto!important;margin-right:auto!important;border:1px solid var(--rw-border)!important;border-radius:var(--rw-panel-radius)!important;background:var(--rw-panel)!important}
#dashboard #logbookPage #voyageTrackLatest{margin-top:0!important;margin-bottom:var(--rw-title-gap)!important;padding:var(--rw-panel-top) var(--rw-panel-inset) var(--rw-panel-inset)!important}
#dashboard #logbookPage #voyageTrackPeak{margin-top:var(--rw-title-gap)!important;margin-bottom:0!important;padding:var(--rw-panel-top) var(--rw-panel-inset) var(--rw-panel-inset)!important}
#dashboard #logbookPage .gap-negative{color:#ffc57d!important}
#dashboard #logbookPage .gap-positive{color:#54eabf!important}
#dashboard #logbookPage #logbookChart .rw-radar button,#dashboard #boatyardPage #trimDeckList .rw-tabs button,#dashboard #logbookPage .rw-log-pager button{position:relative;box-sizing:border-box!important;min-width:0;min-height:40px!important;padding:8px 2px 10px!important;border:1px solid var(--rw-border)!important;border-radius:8px!important;background:var(--rw-panel)!important;color:#aec4d4!important;box-shadow:none!important;font-size:clamp(10px,2.9vw,13px)!important;font-weight:700!important;line-height:1.2!important;cursor:pointer;touch-action:manipulation;transition:background .18s,color .18s,border-color .18s}
#dashboard #logbookPage #logbookChart .rw-radar button[data-range]{min-height:32px!important;padding:5px 2px 7px!important}
#dashboard #logbookPage #logbookChart .rw-radar button.on,#dashboard #logbookPage #logbookChart .rw-radar button[aria-pressed="true"],#dashboard #boatyardPage #trimDeckList .rw-tabs button[aria-pressed="true"]{background:#153747!important;border-color:#396779!important;color:var(--rw-accent)!important}
#dashboard #logbookPage #logbookChart .rw-radar button.on:after,#dashboard #logbookPage #logbookChart .rw-radar button[aria-pressed="true"]:after,#dashboard #boatyardPage #trimDeckList .rw-tabs button[aria-pressed="true"]:after{content:"";position:absolute;bottom:2px;left:25%;width:50%;height:2px;border-radius:1px;background:var(--rw-accent);pointer-events:none}
#dashboard #logbookPage #logbookChart .rw-radar button:focus-visible,#dashboard #boatyardPage #trimDeckList .rw-tabs button:focus-visible,#dashboard #logbookPage .rw-log-pager button:focus-visible{outline:2px solid var(--rw-accent)!important;outline-offset:2px}

/* Voyage Log: document scrolling, three complete log entries per page. */
#dashboard #logbookPage .logbook-timeline-card>.label{display:flex!important;align-items:baseline;justify-content:space-between;gap:8px;scroll-margin-top:12px}
#dashboard #logbookPage .rw-log-total{font-size:11px!important;color:var(--rw-muted)!important;white-space:nowrap;font-weight:500}
#dashboard #logbookPage #openSeaTimeline.rw-paged-log{box-sizing:border-box!important;min-width:0!important;max-width:var(--rw-chart-width)!important;max-height:none!important;height:auto!important;overflow:visible!important;padding:0!important;margin:0 auto!important;border:0!important;overflow-wrap:anywhere;touch-action:pan-y pinch-zoom}
#dashboard #logbookPage #openSeaTimeline .rw-log-pager{display:grid;grid-template-columns:minmax(0,1fr) minmax(64px,1fr) minmax(0,1fr);gap:var(--rw-button-gap);align-items:center;padding:4px;border:1px solid var(--rw-border);border-radius:10px;background:#0a1a2a}
#dashboard #logbookPage #openSeaTimeline .rw-log-pager button{width:100%;min-height:40px!important;white-space:nowrap}
#dashboard #logbookPage #openSeaTimeline .rw-log-pager button:not(:disabled){color:var(--rw-accent)!important;background:#153747!important;border-color:#396779!important}
#dashboard #logbookPage #openSeaTimeline .rw-log-pager button:disabled{color:#617d8e!important;opacity:.72!important;cursor:default}
#dashboard #logbookPage #openSeaTimeline .rw-log-page-status{display:flex;flex-direction:column;align-items:center;gap:2px;color:var(--rw-muted);font-size:10px;line-height:1.2;font-variant-numeric:tabular-nums;white-space:nowrap}
#dashboard #logbookPage #openSeaTimeline .rw-log-page-status strong{color:var(--rw-ink);font-size:13px}
#dashboard #logbookPage #openSeaTimeline .rw-log-list{position:relative;display:grid;grid-template-columns:minmax(0,1fr);gap:var(--rw-card-row-gap);margin:var(--rw-title-gap) 0!important;padding:0 0 0 14px!important;border:0}
#dashboard #logbookPage #openSeaTimeline .rw-log-list:before{content:"";position:absolute;left:3px;top:18px;bottom:18px;width:1px;background:#31586a;pointer-events:none}
#dashboard #logbookPage #openSeaTimeline .timeline-entry{position:relative;padding:0!important;margin:0!important;box-sizing:border-box;min-width:0}
#dashboard #logbookPage #openSeaTimeline .timeline-dot{left:-15px!important;top:15px!important;width:8px!important;height:8px!important;border-radius:50%;background:var(--rw-log-tone,#51e0ff)!important;box-shadow:none!important}
#dashboard #logbookPage #openSeaTimeline .timeline-entry-body{min-width:0;box-sizing:border-box;padding:var(--rw-panel-top) var(--rw-panel-inset) var(--rw-panel-inset)!important;background:var(--rw-panel)!important;border:1px solid var(--rw-border)!important;border-radius:var(--rw-panel-radius)!important}
#dashboard #logbookPage #openSeaTimeline .rw-log-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 8px;margin:0 0 7px}
#dashboard #logbookPage #openSeaTimeline .timeline-date{font-size:14px!important;font-weight:750!important;color:var(--rw-ink)!important;line-height:1.2!important;margin:0!important}
#dashboard #logbookPage #openSeaTimeline .timeline-meta{display:inline-flex;align-items:center;justify-content:center;color:var(--rw-log-tone)!important;font-size:10px!important;font-weight:700!important;line-height:1.2!important;border:1px solid color-mix(in srgb,var(--rw-log-tone) 50%,#29465a);border-radius:6px;background:#102332;min-height:22px;padding:3px 7px;letter-spacing:0!important;overflow-wrap:anywhere}
#dashboard #logbookPage #openSeaTimeline .timeline-title{font-size:15px!important;font-weight:700!important;line-height:1.35!important;color:var(--rw-ink)!important;margin:0 0 8px!important;white-space:normal!important;overflow-wrap:anywhere}
#dashboard #logbookPage #openSeaTimeline .timeline-status-group{display:flex!important;justify-content:flex-start!important;flex-wrap:wrap!important;gap:var(--rw-button-gap)!important;min-width:0}
#dashboard #logbookPage #openSeaTimeline .timeline-voyage-state,#dashboard #logbookPage #openSeaTimeline .timeline-trend{font-size:10px!important;font-weight:650!important;border-radius:5px!important;min-height:20px!important;padding:3px 7px!important;white-space:normal!important;overflow-wrap:anywhere!important}
/* Share the HUD palette across the Voyage Track snapshot and Voyage Log badges. */
#dashboard #logbookPage :is(#voyageTrackLatest,#openSeaTimeline) :is(.timeline-voyage-state,.timeline-trend){color:var(--rw-log-badge-tone,#92a5b7)!important;border-color:var(--rw-log-badge-tone,#92a5b7)!important;background:color-mix(in srgb,var(--rw-log-badge-tone,#92a5b7) 10%,#0a1b2a)!important}
${Object.entries(rwHudStates).map(([key,style])=>"#dashboard #logbookPage :is(#voyageTrackLatest,#openSeaTimeline) .timeline-voyage-state.state-"+key.toLowerCase()+"{--rw-log-badge-tone:"+style.color+"}").join("\n")}
${Object.entries(rwHudTrends).map(([key,style])=>"#dashboard #logbookPage :is(#voyageTrackLatest,#openSeaTimeline) .timeline-trend.trend-"+key.toLowerCase().replace(/_/g,"-")+"{--rw-log-badge-tone:"+style.color+"}").join("\n")}
#dashboard #logbookPage #openSeaTimeline .timeline-metric-line.snapshot-metrics{box-sizing:border-box;display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important;padding:10px 0 0!important;margin:var(--rw-title-gap) 0!important;border-top:1px solid var(--rw-border);width:100%!important;min-width:0!important;line-height:1.3!important}
#dashboard #logbookPage #openSeaTimeline .timeline-metric-line .snapshot-metric{display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:4px!important;box-sizing:border-box;min-width:0!important;margin:0!important;white-space:normal!important}
#dashboard #logbookPage #openSeaTimeline .timeline-metric-line .snapshot-metric+.snapshot-metric{border-left:1px solid #29465a;padding-left:5px}
#dashboard #logbookPage #openSeaTimeline .timeline-metric-line .snapshot-metric i{display:block!important;font-size:10px!important;font-style:normal;color:var(--rw-muted)!important;line-height:1.1!important}
#dashboard #logbookPage #openSeaTimeline .timeline-metric-line .snapshot-metric b{display:block!important;font-variant-numeric:tabular-nums;font-size:clamp(10px,2.9vw,12px)!important;line-height:1.2!important;overflow-wrap:anywhere!important;white-space:normal!important}
#dashboard #logbookPage #openSeaTimeline .timeline-note{color:#c8dbe7!important;font-size:13px!important;line-height:1.5!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;margin:0!important}
@media(max-width:340px){#dashboard #logbookPage #openSeaTimeline .timeline-metric-line.snapshot-metrics{grid-template-columns:repeat(2,minmax(0,1fr))!important}#dashboard #logbookPage #openSeaTimeline .timeline-metric-line .snapshot-metric:nth-child(3){border-left:0;padding-left:0}}
@media(prefers-reduced-motion:reduce){#dashboard #logbookPage #logbookChart .rw-radar button,#dashboard #boatyardPage #trimDeckList .rw-tabs button,#dashboard #logbookPage .rw-log-pager button{transition:none!important}}
`;
            document.head.append(style);
        }
        const toggle = document.getElementById("healthMatrixToggle");
        if (toggle) {
            toggle.setAttribute("aria-controls", "healthMatrixDetail");
            toggle.type = "button";
        }
        document.querySelectorAll("#dashboard .nav-tab").forEach(tab => {
            tab.type = "button";
            if (tab.classList.contains("active")) tab.setAttribute("aria-current", "page");
            else tab.removeAttribute("aria-current");
        });
        document.querySelectorAll("#dashboard .page-actions .utility-button").forEach(button => {
            if (button.querySelector(".rw-control-icon")) return;
            const action = button.getAttribute("onclick") || "";
            let label, direction;
            if (action.includes("showIntro")) { label = "Back to Intro"; direction = "rw-to-intro"; }
            else if (action.includes("scrollToTop")) { label = "Back to Top"; direction = "rw-to-top"; }
            else return;
            const icon = document.createElement("span");
            icon.className = "rw-control-icon " + direction;
            icon.setAttribute("aria-hidden", "true");
            const text = document.createElement("span");
            text.textContent = label;
            button.type = "button";
            button.replaceChildren(icon, text);
        });
        setHealthMatrixOpen(false, false);
    }

    function scrollToTop() {
        window.scrollTo(0, 0);
    }

    window.addEventListener("DOMContentLoaded", () => {
        initRiverWatchControls();
        initRiverWatchHud();
        initRiverWatchIntro();
        rwInitLocalization();
        setBootState("syncing", "INITIALIZING");
        bootRiverWatch();
    });

    /* Sprint #008 Patch-1 : Health Matrix Toggle + Summary Binding */

    function setText(id, value) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    }

    function initHealthMatrixState() {
        // Ordinary market-data refreshes preserve the currently visible detail.
        // Fresh app entry or navigation from another page resets it to closed.
        const detail = document.getElementById("healthMatrixDetail");
        if (!detail) return;
        const selected = detail.dataset.activeHealth;
        setHealthMatrixOpen(!detail.hidden, false, ["river", "voyage", "boat"].includes(selected) ? selected : "");
    }

    function updateHealthMatrixSummary() {
        const c = riverwatch?.calc || {};

        setText("summaryVoyageHealth", scoreText(c.voyageHealth));
        setText("summaryRiverHealth", scoreText(c.riverHealth));
        setText("summaryBoatHealth", scoreText(c.boatHealth));

        setText("summaryVoyageStatus", stripScoreSuffix(document.getElementById("voyageStatus")?.textContent || "--"));
        setText("summaryRiverStatus", stripScoreSuffix(document.getElementById("riverStatus")?.getAttribute("aria-label") || document.getElementById("riverStatus")?.textContent || "--"));
        setText("summaryBoatStatus", stripScoreSuffix(document.getElementById("boatStatus")?.textContent || "--"));
    }

    // Health detail console: presentation only; all source scores and units stay unchanged.
    function healthConsoleTone(score, bands = [90, 75, 60, 40]) {
        const value = toFiniteNumber(score);
        if (value === null) return "#92a5b7";
        const rank = bands.findIndex(min => value >= min);
        return ["#54eabf", "#51e0ff", "#ffc57d", "#ffad75", "#ff7888"][rank < 0 ? 4 : rank];
    }

    function healthConsoleCardTone(key, score) {
        const value = toFiniteNumber(score);
        if (value === null) return "#92a5b7";
        return healthConsoleTone(value, HEALTH_STATUS_TABLES[key].slice(0, 4).map(row => row.min));
    }

    function updateHealthConsoleMeter(row, value, tone, kind = "segmented", target = null) {
        if (!row) return;
        let meter = row.querySelector(".rw-health-meter");
        if (!meter) {
            meter = document.createElement("i");
            meter.className = "rw-health-meter";
            meter.setAttribute("aria-hidden", "true");
            const fill = document.createElement("i");
            fill.className = "rw-health-meter-fill";
            meter.append(fill);
            row.append(meter);
        }
        const number = toFiniteNumber(value);
        meter.dataset.kind = kind;
        meter.classList.toggle("rw-meter-unknown", number === null);
        meter.classList.toggle("rw-meter-target", Number.isFinite(target));
        meter.style.setProperty("--rw-fill", (number === null ? 0 : Math.min(100, Math.max(0, number))) + "%");
        meter.style.setProperty("--rw-meter-tone", tone);
        meter.style.setProperty("--rw-target", (Number.isFinite(target) ? Math.min(100, Math.max(0, target)) : 0) + "%");
    }

    function renderHealthDetailConsole() {
        const detail = document.getElementById("healthMatrixDetail");
        if (!detail) return;
        const calc = riverwatch.calc || {};
        if (!document.getElementById("rwHealthDetailStyles")) {
            const style = document.createElement("style");
            style.id = "rwHealthDetailStyles";
            style.textContent = `
#healthMatrixDetail.rw-detail-console {display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))!important;align-items:start!important;gap:12px!important;margin-top:13px!important}
#healthMatrixDetail.rw-detail-console[hidden],#healthMatrixDetail.rw-detail-console .health-card[hidden]{display:none!important}
#healthMatrixDetail.rw-detail-console.rw-single-health{grid-template-columns:minmax(0,520px)!important;justify-content:center!important}
#healthMatrixDetail.rw-detail-console .health-card{box-sizing:border-box!important;min-width:0!important;width:100%!important;height:auto!important;min-height:0!important;padding:14px!important;border:1px solid #355266!important;border-radius:14px!important;overflow:hidden;background:radial-gradient(ellipse at 80% 0%,color-mix(in srgb,var(--rw-detail-tone) 10%,transparent),transparent 48%),linear-gradient(155deg,#0e2637,#091827 85%)!important;box-shadow:inset 0 1px color-mix(in srgb,var(--rw-detail-tone) 40%,transparent);gap:0!important;align-self:start!important}
#healthMatrixDetail.rw-detail-console [data-health-detail="river"]{order:0}
#healthMatrixDetail.rw-detail-console [data-health-detail="voyage"]{order:1}
#healthMatrixDetail.rw-detail-console [data-health-detail="boat"]{order:2}
#healthMatrixDetail.rw-detail-console .rw-health-head{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;align-items:center;gap:4px 8px;padding:0 0 13px;border-bottom:1px solid #2b475a;margin-bottom:6px}
#healthMatrixDetail.rw-detail-console .rw-health-head>.label{grid-column:1;grid-row:1;display:flex!important;align-items:center;gap:4px;font-size:16px!important;line-height:1.2!important;font-weight:700!important;letter-spacing:0!important;color:#eafaff!important;text-transform:none!important;margin:0!important}
#healthMatrixDetail.rw-detail-console .rw-health-head .health-icon{width:18px!important;height:18px!important;margin:0!important;flex:none}
#healthMatrixDetail.rw-detail-console .rw-health-head>.health-value{grid-column:2;grid-row:1/3;align-self:center;text-align:right;white-space:nowrap;margin:0!important;color:var(--rw-detail-tone)!important;font-size:37px!important;font-weight:750!important;line-height:1!important;letter-spacing:-1px;font-variant-numeric:tabular-nums}
#healthMatrixDetail.rw-detail-console .rw-health-head>.health-value:after{content:"/100";color:#8eaabd;font-size:10px;font-weight:500;letter-spacing:0;margin-left:3px}
#healthMatrixDetail.rw-detail-console .rw-health-head>.health-value.rw-health-pending:after{content:none}
#healthMatrixDetail.rw-detail-console .rw-health-head>.status-sub{grid-row:2;grid-column:1;margin:0!important;font-size:11px!important;line-height:1.45!important;font-weight:700!important;color:var(--rw-detail-tone)!important;white-space:normal!important;overflow-wrap:anywhere}
#healthMatrixDetail.rw-detail-console .rw-health-head>.status-sub small{display:block;color:#9fb8ca;font-weight:500;font-size:10px;margin-top:2px}
#healthMatrixDetail.rw-detail-console .metric-list,#healthMatrixDetail.rw-detail-console .voyage-flow{width:100%!important;max-width:100%!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:none!important;grid-auto-rows:auto!important;gap:0!important;align-content:start!important;flex:none!important;margin:0!important}
#healthMatrixDetail.rw-detail-console .metric-list>div,#healthMatrixDetail.rw-detail-console .voyage-step{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;grid-template-rows:auto auto;grid-auto-rows:auto!important;align-items:baseline!important;align-content:start!important;justify-content:normal!important;gap:7px 7px!important;width:100%!important;min-width:0!important;max-width:none!important;min-height:0!important;height:auto!important;box-sizing:border-box!important;box-shadow:none!important;border:0!important;border-bottom:1px solid #20394b!important;border-radius:0!important;background:none!important;padding:11px 2px!important;margin:0!important}
#healthMatrixDetail.rw-detail-console .metric-list>div:last-child{border-bottom:0!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>span,#healthMatrixDetail.rw-detail-console .voyage-step>span{display:block!important;min-width:0!important;width:auto!important;max-width:100%!important;margin:0!important;align-self:auto!important;white-space:normal!important;overflow-wrap:anywhere;line-height:1.25!important;font-size:12px!important;letter-spacing:0!important;font-weight:650!important;color:#c4d8e7!important;text-align:left!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>span.label-with-meta,#healthMatrixDetail.rw-detail-console .voyage-step>span.label-with-meta{display:block!important;white-space:normal!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>span small,#healthMatrixDetail.rw-detail-console .voyage-step>span small,#healthMatrixDetail.rw-detail-console .voyage-step>span em{display:inline!important;color:#96aec0!important;font-size:10px!important;font-weight:500!important;white-space:normal!important;letter-spacing:0!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>span .stale-meta{color:#ffc57d!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>b,#healthMatrixDetail.rw-detail-console .voyage-step>b{display:block!important;align-self:auto!important;width:auto!important;max-width:100%!important;min-width:0!important;margin:0!important;color:#eafaff!important;font-size:13px!important;font-weight:650!important;line-height:1.25!important;text-align:right!important;white-space:normal!important;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
#healthMatrixDetail.rw-detail-console .metric-list>div>b .metric-score{color:var(--rw-row-tone,#92a5b7)!important;font-size:12px!important;font-weight:700!important;opacity:1!important}
#healthMatrixDetail.rw-detail-console .rw-health-meter{display:block!important;position:relative;grid-column:1/-1;height:9px!important;min-height:0!important;width:100%!important;min-width:0!important;padding:0!important;border:0!important;margin:0!important;background:#294657!important;border-radius:2px;overflow:visible;box-sizing:border-box}
#healthMatrixDetail.rw-detail-console .rw-health-meter[data-kind="segmented"]{border-radius:0;mask-image:repeating-linear-gradient(90deg,#000 0 calc(2.083333% - 1.6px),transparent calc(2.083333% - 1.6px) 2.083333%);-webkit-mask-image:repeating-linear-gradient(90deg,#000 0 calc(2.083333% - 1.6px),transparent calc(2.083333% - 1.6px) 2.083333%)}
#healthMatrixDetail.rw-detail-console .rw-health-meter-fill{display:block!important;width:var(--rw-fill)!important;height:100%!important;margin:0!important;padding:0!important;border:0!important;border-radius:inherit;box-sizing:border-box;background:var(--rw-meter-tone);transform-origin:left}
#healthMatrixDetail.rw-detail-console .rw-health-meter-fill.rw-fill-pending{transform:scaleX(0)}
#healthMatrixDetail.rw-detail-console .rw-health-meter-fill.rw-fill-enter{animation:rw-health-entry-fill .8s cubic-bezier(.35,.10,.30,1) var(--rw-entry-delay,100ms) 1 both}
@keyframes rw-health-entry-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
/* Keep the brief user-triggered status reveal even on reduced-motion phones. */
@media(prefers-reduced-motion:reduce){#healthMatrixDetail.rw-detail-console .rw-health-meter-fill.rw-fill-enter{animation-duration:.65s}}
#healthMatrixDetail.rw-detail-console .rw-meter-unknown{opacity:.5}
#healthMatrixDetail.rw-detail-console .rw-meter-target:after{content:"";position:absolute;top:-3px;bottom:-3px;left:var(--rw-target);border-left:2px solid #cceafa;pointer-events:none}
#healthMatrixDetail.rw-detail-console .rw-health-meter[data-kind="target"] .rw-health-meter-fill{background:transparent;border:1px solid #9ab9d0!important}
#healthMatrixDetail.rw-detail-console .boat-health-list>div{align-items:center!important;padding:13px 2px!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>.rw-boat-label{display:flex!important;flex-direction:column;align-items:flex-start;gap:3px}
#healthMatrixDetail.rw-detail-console .rw-boat-label>span{display:block!important;white-space:normal!important;font-size:12px!important;line-height:1.25!important;color:#c4d8e7!important;margin:0!important;font-weight:650!important}
#healthMatrixDetail.rw-detail-console .metric-list>div>.rw-boat-label>.rw-boat-state{display:block!important;margin:0!important;color:var(--rw-row-tone)!important;font-size:10px!important;font-weight:650!important;line-height:1.25}
#healthMatrixDetail.rw-detail-console .boat-health-list>div>b{font-size:23px!important;color:var(--rw-row-tone)!important;font-weight:750!important;line-height:1!important;white-space:nowrap!important}
#healthMatrixDetail.rw-detail-console .boat-health-list>div>b .rw-score-unit{display:inline!important;color:#8eaabd!important;font-size:10px!important;font-weight:500!important;margin-left:3px}
#healthMatrixDetail.rw-detail-console .voyage-flow{grid-template-columns:repeat(2,minmax(0,1fr))!important;column-gap:7px!important}
#healthMatrixDetail.rw-detail-console .voyage-step{grid-column:1/-1}
#healthMatrixDetail.rw-detail-console .voyage-step>b{font-size:16px!important}
#healthMatrixDetail.rw-detail-console .voyage-step .target-gap-direction{display:inline!important;font-size:inherit!important}
#healthMatrixDetail.rw-detail-console .voyage-step .target-gap-direction.gap-down{color:#ffc092!important}
#healthMatrixDetail.rw-detail-console .rw-route-legend{grid-column:1/-1;text-align:right;color:#96aec0;font-size:10px;padding:3px 2px 5px}
#healthMatrixDetail.rw-detail-console .rw-route-gap{margin:4px 0 8px!important;padding:10px!important;border:1px solid #355063!important;border-radius:8px!important;background:#0c1b29!important;grid-template-rows:auto!important}
#healthMatrixDetail.rw-detail-console .voyage-time-step{grid-column:auto;display:flex!important;flex-direction:column!important;align-items:flex-start!important;justify-content:flex-start!important;gap:7px!important;padding:10px 8px!important;border:1px solid #284255!important;border-radius:8px!important;background:#0a1927!important}
#healthMatrixDetail.rw-detail-console .voyage-time-step>span.voyage-time-label{display:flex!important;flex-direction:column!important;gap:4px!important;white-space:normal!important}
#healthMatrixDetail.rw-detail-console .voyage-time-step>span.voyage-time-label>em.label-meta{white-space:normal!important;overflow-wrap:anywhere!important}
#healthMatrixDetail.rw-detail-console .voyage-time-step>b{white-space:normal!important;text-align:left!important}
@media(max-width:370px){#healthMatrixDetail.rw-detail-console .health-card{padding:11px!important}#healthMatrixDetail.rw-detail-console .metric-list>div,#healthMatrixDetail.rw-detail-console .voyage-step{grid-template-columns:minmax(0,1fr) minmax(0,auto)!important}#healthMatrixDetail.rw-detail-console .metric-list>div>b{font-size:12px!important}#healthMatrixDetail.rw-detail-console .boat-health-list>div>b{font-size:21px!important}}

`;
            document.head.append(style);
        }
        detail.classList.add("rw-detail-console");


        detail.querySelectorAll("[data-health-detail]").forEach(card => {
            const key = card.dataset.healthDetail;
            const score = toFiniteNumber(calc[key + "Health"]);
            card.style.setProperty("--rw-detail-tone", healthConsoleCardTone(key, score));
            const label = card.querySelector(".label");
            const value = card.querySelector(".health-value");
            const status = card.querySelector(".status-sub");
            if (label && value && status && !card.querySelector(".rw-health-head")) {
                const header = document.createElement("div");
                header.className = "rw-health-head";
                card.prepend(header);
                header.append(label, value, status);
            }
            if (value) {
                value.classList.toggle("rw-health-pending", score === null);
                const number = value.querySelector("span");
                if (number) number.textContent = score === null ? "—" : Math.round(score);
            }
            if (key === "river" && status) {
                const parts = status.textContent.split(" · ");
                if (parts.length > 1) {
                    status.textContent = parts[0];
                    const extra = document.createElement("small");
                    // Keep the original whole status in the accessibility name.
                    extra.textContent = parts.slice(1).join(" · ");
                    status.append(extra);
                    status.setAttribute("aria-label", parts.join(" · "));
                } else {
                    status.removeAttribute("aria-label");
                }
            }
        });

        const river = document.getElementById("riverMetricList");
        river?.querySelectorAll(":scope > div").forEach(row => {
            const score = toFiniteNumber(row.dataset.rwScore);
            const tone = healthConsoleTone(score);
            row.style.setProperty("--rw-row-tone", tone);
            updateHealthConsoleMeter(row, score, tone);
        });

        const boatMetrics = [
            ["enginePower", calc.enginePowerScore, [100, 95, 85, 70]],
            ["fuelSupply", calc.fuelSupply, [100, 95, 85, 70]],
            ["allocationAlignment", calc.trimBalance, [95, 85, 70, 70]],
            ["riverSuitability", calc.riverFit, [100, 90, 90, 90]]
        ];
        boatMetrics.forEach(([id, rawScore, bands]) => {
            const display = document.getElementById(id);
            const row = display?.parentElement;
            if (!row) return;
            const score = toFiniteNumber(rawScore);
            const tone = healthConsoleTone(score, bands);
            row.style.setProperty("--rw-row-tone", tone);
            const existing = display.querySelector(".metric-score");
            if (existing) existing.remove();
            const stateText = existing ? display.textContent.trim() : (row.querySelector(".rw-boat-state")?.textContent || display.textContent.trim());
            let container = row.querySelector(".rw-boat-label");
            if (!container) {
                const label = row.querySelector(":scope > span");
                if (!label) return;
                container = document.createElement("span");
                container.className = "rw-boat-label";
                label.before(container);
                container.append(label);
            }
            let status = container.querySelector(".rw-boat-state");
            if (!status) {
                status = document.createElement("small");
                status.className = "rw-boat-state";
                container.append(status);
            }
            status.textContent = stateText;
            display.textContent = score === null ? "—" : Math.round(score);
            if (score !== null) {
                const unit = document.createElement("small");
                unit.className = "rw-score-unit";
                unit.textContent = "/100";
                display.append(unit);
            }
            updateHealthConsoleMeter(row, score, tone);
        });

        const route = [
            ["currentPosition", toFiniteNumber(calc.currentPosition), "#51e0ff", "solid"],
            ["adjustedArrival", toFiniteNumber(calc.adjustedArrival), "#54eabf", "solid"],
            ["openSeaTarget", toFiniteNumber(calc.openSeaTarget), "#a4c4d9", "target"]
        ];
        const scale = Math.max(0, ...route.map(item => item[1] ?? 0));
        const target = route[2][1];
        const marker = scale > 0 && target !== null && target > 0 ? target / scale * 100 : null;
        route.forEach(([id, value, tone, kind]) => {
            const row = document.getElementById(id)?.parentElement;
            const percent = value !== null && scale > 0 ? value / scale * 100 : null;
            updateHealthConsoleMeter(row, percent, tone, kind, marker);
        });
        const gap = document.getElementById("voyageGap")?.parentElement;
        if (gap) {
            gap.classList.add("rw-route-gap");
            let legend = gap.parentElement.querySelector(".rw-route-legend");
            if (!legend) {
                legend = document.createElement("div");
                legend.className = "rw-route-legend";
                gap.before(legend);
            }
            legend.textContent = "│ Target level";
            legend.hidden = marker === null;
        }
    }

    // FIRST MATE · cosmetic telemetry, using the existing visible-only cluster clock.
    // Stable, irregular 3D graph: no financial or health inputs are modified.
    // Shared route geometry and timing: equal velocity, not equal transit duration.
    const rwFirstMateRoutes=[
        [[49,96],[88,96],[127,67],[149,58],[253,58],[267,67],[283,77]],
        [[246,65],[249,69],[265,69],[283,77]],
        [[351,96],[328,96],[312,88],[298,73],[283,77]]
    ].map(points=>{
        const lengths=points.slice(1).map((p,i)=>Math.hypot(p[0]-points[i][0],p[1]-points[i][1]));
        return {points,lengths,length:lengths.reduce((s,v)=>s+v,0)};
    });
    const rwFirstMateLaunch=.35, rwFirstMateSpeed=80;
    const rwFirstMateModel = (() => {
        let seed = 0x4d415445;
        const random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        const nodes = [], edges = [], links = [];
        for (let i = 0; i < 128; i++) {
            // Jittered equal-area strata ensure a round silhouette at every angle,
            // without the regular triangular/latitude pattern of a globe mesh.
            const surface=i<92;
            const z = surface ? Math.max(-.998,Math.min(.998,1-2*(i+.2+random()*.6)/92)) : random()*2-1;
            const a = surface ? i*2.399963229728653 + (random()-.5)*.92 : random()*Math.PI*2;
            const radial = surface ? .94 + random()*.06 : .20 + random()*.64;
            const xy = Math.sqrt(1-z*z) * radial;
            nodes.push({x: xy*Math.cos(a), y: xy*Math.sin(a), z:z*radial,
                size:.45 + Math.pow(random(),1.9)*1.25, bright:.50+random()*.49, flicker:random()*12});
            links.push([]);
        }
        for (let i=0;i<nodes.length;i++){
            const u=nodes[i];
            const nearest=nodes.map((v,j)=>({j,d:(u.x-v.x)**2+(u.y-v.y)**2+(u.z-v.z)**2}))
                .filter(v=>v.j!==i).sort((a,b)=>a.d-b.d);
            const count=2+Math.floor(random()*2.7);
            for(const {j} of nearest.slice(0,count)){
                if(links[i].includes(j))continue;
                edges.push([i,j]);links[i].push(j);links[j].push(i);
            }
        }
        // Shuffle a complete set of all three sources each round. No source is
        // skipped or repeated within one round, but the order and idle time vary.
        const ordering=[];
        for(let round=0;round<12;round++){
            const group=[0,1,2];
            for(let j=group.length-1;j>0;j--){
                const k=Math.floor(random()*(j+1));[group[j],group[k]]=[group[k],group[j]];
            }
            if(ordering.length&&group[0]===ordering.at(-1)){[group[0],group[1]]=[group[1],group[0]];}
            if(round===11&&group.at(-1)===ordering[0]){[group[1],group[2]]=[group[2],group[1]];}
            ordering.push(...group);
        }
        let total=0;
        const events=ordering.map(target=>{
            const start=total;
            const travel=rwFirstMateRoutes[target].length/rwFirstMateSpeed;
            // Allow the reception + neural propagation to finish before collecting again.
            total+=rwFirstMateLaunch+travel+1.42+.25+random()*.62;
            let n=Math.floor(random()*nodes.length),chain=[n];
            for(let k=0;k<4;k++){
                const next=links[n].filter(j=>!chain.includes(j));
                if(!next.length)break;
                n=next[Math.floor(random()*next.length)];chain.push(n);
            }
            return {start,chain,target,travel};
        });
        return {nodes,edges,events,total};
    })();

    function rwDrawFirstMate(c, phase, tones, values) {
        const {nodes,edges,events,total}=rwFirstMateModel;
        const x=284,y=56,r=23,pi=Math.PI;
        // The shared instrument clock already slows under reduced-motion and pauses offscreen.
        // Keep the requested live HUD active rather than independently freezing it.
        const t=Math.max(0,phase);
        // The equatorial plane and satellite share exactly the same orthonormal
        // basis. Positive body rotation moves +U toward -V, like the satellite.
        const orbitR=30.5,orbitTilt=.99,orbitRoll=-.47;
        const cr=Math.cos(orbitRoll),sr=Math.sin(orbitRoll),ct=Math.cos(orbitTilt),st=Math.sin(orbitTilt);
        const U=[cr,sr,0],V=[-sr*ct,cr*ct,st],axis=[-sr*st,cr*st,-ct];
        const cy=Math.cos(t*2*pi/9),sy=Math.sin(t*2*pi/9);
        const pos=nodes.map(n=>{
            const u=n.x*cy+n.z*sy,v=-n.x*sy+n.z*cy;
            const xx=U[0]*u+axis[0]*n.y+V[0]*v;
            const yy=U[1]*u+axis[1]*n.y+V[1]*v;
            const z=U[2]*u+axis[2]*n.y+V[2]*v;
            // Gentle perspective preserves a circular projected silhouette.
            const perspective=Math.sqrt(1-.20*.20)/(1-z*.20);
            return {x:x+xx*r*perspective,y:y+yy*r*perspective,z};
        });
        const clock=t%total;
        let ev=events[0]; for(const event of events){if(event.start>clock)break;ev=event;}
        const age=clock-ev.start;
        const active=phase>0?ev.target:-1;
        const signal=active>=0&&Number.isFinite(values[active]);
        // Identity colors are independent of diagnostic/status colors on health gauges.
        const sourceColors=['#45d9ff','#ffd27e','#62efb8']; // River / Voyage / Boat
        const sourceColor=signal?sourceColors[active]:'#9bd8e5';
        // Telemetry is collected FROM each health gauge TO the First Mate.
        const routes=rwFirstMateRoutes;
        const launch=rwFirstMateLaunch, arrival=launch+ev.travel, networkAge=age-arrival;
        const ack=signal&&networkAge>=0&&networkAge<.92?Math.pow(1-networkAge/.92,.72):0;
        // Decorative inference continues while the sphere is not processing a receipt.
        // A separate white-blue path never acknowledges, changes or sends real data.
        const computeCycle=1.28,computeTick=Math.floor(t/computeCycle);
        const computeAge=t-computeTick*computeCycle;
        const computeChain=events[(computeTick*11+5)%events.length].chain;
        const computeGain=phase<=0?0:!signal?1:networkAge<0?Math.min(1,-networkAge/.18):Math.max(0,Math.min(1,(networkAge-1.4)/.18));
        const computeColor='#daf4ff';
        // Symbolic satellite follows the sphere's shared equatorial plane.
        const orbitAngle=.12-t*2*pi/7.5;
        const satU=orbitR*Math.cos(orbitAngle),satV=orbitR*Math.sin(orbitAngle);
        const satZ=(U[2]*satU+V[2]*satV)/orbitR;
        const satX=x+U[0]*satU+V[0]*satV;
        const satY=y+U[1]*satU+V[1]*satV;
        const satColor='#8de7f5'; // same cyan family as the main hologram
        function line(points,color,width,alpha){
            c.globalAlpha=alpha;c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));
            c.strokeStyle=color;c.lineWidth=width;c.stroke();
        }
        function dot(x,y,r,color,alpha){
            c.globalAlpha=alpha;c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,pi*2);c.fill();
        }
        function along(route,q){
            const {points,lengths,length}=route;
            let d=q*length;
            for(let i=0;i<lengths.length;i++){
                if(d<=lengths[i]||i===lengths.length-1){
                    const f=Math.max(0,Math.min(1,d/lengths[i]));
                    return [points[i][0]+(points[i+1][0]-points[i][0])*f,points[i][1]+(points[i+1][1]-points[i][1])*f];
                }
                d-=lengths[i];
            }
        }
        c.save();c.lineCap='round';c.lineJoin='round';
        // Collect one decorative telemetry packet at a time; incoming pulse then neural activity.
        routes.forEach((geometry,i)=>{
            const route=geometry.points;
            const color=sourceColors[i];
            const rail=tones[i]||'#67d9f5';
            line(route,rail,1.6,.06);
            line(route,rail,.65,.23);
            for(const p of route.slice(1,-1))dot(...p,.60,rail,.22);
            if(signal&&active===i&&age<.60){
                const f=Math.max(0,1-Math.abs(age-.27)/.33),source=route[0];
                dot(...source,2.3,color,.58*f);
                c.globalAlpha=.50*f;c.strokeStyle=color;c.lineWidth=.75;
                c.beginPath();c.arc(...source,2+4*(age/.60),0,pi*2);c.stroke();
            }
            if(signal&&active===i&&age>=launch&&age<arrival+.65){
                const q=Math.min(1,(age-launch)/(arrival-launch));
                if(q<1){
                    const tail=Array.from({length:16},(_,j)=>along(geometry,Math.max(0,q-j*20/(15*geometry.length))));
                    for(let j=0;j<tail.length-1;j++)line([tail[j],tail[j+1]],color,1.4-j*.045,.88*(1-j/16));
                    const head=along(geometry,q);c.shadowColor=color;c.shadowBlur=4;
                    dot(...head,2.0,color,.99);c.shadowBlur=0;
                    dot(...head,.65,'#eefeff',.76);
                }else{
                    const end=route.at(-1),fade=Math.max(0,1-networkAge/.65);
                    dot(...end,3.0,color,.75*fade);
                    c.globalAlpha=.62*fade;c.strokeStyle=color;c.lineWidth=.8;
                    c.beginPath();c.arc(...end,2+5*(1-fade),0,pi*2);c.stroke();
                }
            }
        });
        c.globalAlpha=1;
        const halo=c.createRadialGradient(x,y,5,x,y,32);
        halo.addColorStop(0,'rgba(30,154,205,.048)');halo.addColorStop(.65,'rgba(28,144,200,.022)');halo.addColorStop(1,'rgba(28,144,200,0)');
        c.fillStyle=halo;c.fillRect(x-32,y-32,64,64);
        // A whisper of translucent volume lies BEHIND the mesh, never on top
        // of it. Localized upper-left light fades to a clear lower hemisphere.
        const volume=c.createRadialGradient(x-r*.30,y-r*.35,1,x,y,r);
        volume.addColorStop(0,'rgba(83,181,218,.105)');
        volume.addColorStop(.43,'rgba(49,129,171,.065)');
        volume.addColorStop(.76,'rgba(26,82,123,.026)');
        volume.addColorStop(1,'rgba(41,127,162,.045)');
        dot(x,y,r,volume,1);
        // A fixed direction shades the rim and network, with crisp foreground detail.
        const rimLight=c.createLinearGradient(x-r,y-r,x+r,y+r);
        rimLight.addColorStop(0,'rgba(164,238,255,.45)');
        rimLight.addColorStop(.45,'rgba(133,230,251,.36)');
        rimLight.addColorStop(1,'rgba(77,160,196,.28)');
        c.globalAlpha=1;c.strokeStyle=rimLight;c.lineWidth=.67;
        c.beginPath();c.arc(x,y,r,0,2*pi);c.stroke();
        c.globalAlpha=.13;c.strokeStyle='#d2f8ff';c.lineWidth=.85;
        c.beginPath();c.arc(x,y,r,-.91*pi,-.52*pi);c.stroke();
        // Light is fixed in display space; rotating nodes move through it.
        const lightAt=(px,py,z)=>1+Math.max(-1,Math.min(1,(-.50*(px-x)/r-.50*(py-y)/r+.30*z)))*.065;
        // The projection base and separate, tilted orbital arcs never distort the sphere.
        function ellipse(ex,ey,rx,ry,angle,color,alpha,width){
            c.globalAlpha=alpha;c.strokeStyle=color;c.lineWidth=width;
            c.beginPath();c.ellipse(ex,ey,rx,ry,angle,0,pi*2);c.stroke();
        }
        // A brighter local projector gives the transparent sphere a visible
        // point of origin. Keep the light below the middle of the sphere.
        const projectionPulse=.86+.14*Math.sin(t*.85);
        const beam=c.createLinearGradient(x,y+25,x,y+6);
        beam.addColorStop(0,'rgba(108,234,253,.25)');
        beam.addColorStop(.32,'rgba(69,187,226,.12)');
        beam.addColorStop(1,'rgba(69,187,226,0)');
        c.globalAlpha=projectionPulse;c.fillStyle=beam;
        c.beginPath();c.moveTo(x-5,y+25);c.lineTo(x-16,y+6);c.lineTo(x+16,y+6);c.lineTo(x+5,y+25);c.closePath();c.fill();
        const beamLine=c.createLinearGradient(x,y+25,x,y+7);
        beamLine.addColorStop(0,'rgba(141,239,255,.51)');beamLine.addColorStop(1,'rgba(80,205,244,0)');
        line([[x-3,y+24],[x-13,y+9]],beamLine,.7,projectionPulse);
        line([[x+3,y+24],[x+13,y+9]],beamLine,.7,projectionPulse);
        ellipse(x,y+25,25,4.4,0,'#65d8f1',.67,.85);
        ellipse(x,y+25,16,2.5,0,'#65d8f1',.48,.7);
        ellipse(x,y+25,7.2,1.5,0,'#aff4ff',.52*projectionPulse,.7);
        const projectorGlow=c.createRadialGradient(x,y+25,0,x,y+25,7);
        projectorGlow.addColorStop(0,'rgba(153,245,255,.43)');projectorGlow.addColorStop(1,'rgba(85,210,249,0)');
        c.globalAlpha=projectionPulse;c.fillStyle=projectorGlow;c.beginPath();c.ellipse(x,y+25,8,2.8,0,0,2*pi);c.fill();
        dot(x,y+25,.95,'#d6faff',.68*projectionPulse);
        ellipse(x,y,26,11,.52+Math.sin(t*.13)*.26,'#51e0ff',.12,.55);
        // Back half is drawn behind the neural mesh; front half is drawn after it.
        function satelliteOrbit(front){
            c.globalAlpha=front?.28:.14;c.strokeStyle=satColor;c.lineWidth=.60;
            c.beginPath();c.ellipse(x,y,orbitR,orbitR*Math.cos(orbitTilt),orbitRoll,front?0:pi,front?pi:2*pi);c.stroke();
        }
        function satelliteNode(front){
            if((satZ>=0)!==front)return;
            const obscured=!front&&Math.hypot(satX-x,satY-y)<r;
            const blink=.43+.57*Math.pow(.5+.5*Math.sin(t*2*pi/1.45+.7),2);
            const strength=(front?1:obscured?.43:.72)*(.52+.48*blink);
            const radius=1.65+.35*(satZ+1)/2;
            // Distinguish the satellite by its orbit and pulsing ring, not a new hue.
            c.globalAlpha=strength*.76;c.strokeStyle=satColor;c.lineWidth=.65;
            c.beginPath();c.arc(satX,satY,radius+.48,0,2*pi);c.stroke();
            c.shadowColor=satColor;c.shadowBlur=front?2.6*blink:1.1*blink;
            dot(satX,satY,.92,satColor,strength);
            c.shadowBlur=0;
            dot(satX,satY,.42,'#eaffff',strength*.88);
        }
        satelliteOrbit(false);satelliteNode(false);
        // A single translucent scanning cross-section is confined to the sphere.
        // Rear arc sits behind the mesh, and the brighter front arc sits in front.
        const scanY=y+r*.73*Math.sin(t*2*pi/6.8-.4);
        const scanRx=Math.sqrt(Math.max(0,r*r-(scanY-y)**2))*.97,scanRy=Math.max(.65,scanRx*.09);
        function sphereScan(front){
            c.save();c.beginPath();c.arc(x,y,r,0,2*pi);c.clip();
            const gradient=c.createLinearGradient(x-scanRx,scanY,x+scanRx,scanY);
            gradient.addColorStop(0,'rgba(95,224,245,0)');
            gradient.addColorStop(.22,'rgba(95,224,245,.55)');
            gradient.addColorStop(.52,'rgba(168,245,255,.73)');
            gradient.addColorStop(.83,'rgba(95,224,245,.46)');
            gradient.addColorStop(1,'rgba(95,224,245,0)');
            c.globalAlpha=(front?.79:.32)*(ack>0?.75:1);c.strokeStyle=gradient;c.lineWidth=front?.90:.52;
            c.beginPath();c.ellipse(x,scanY,scanRx,scanRy,0,front?0:pi,front?pi:2*pi);c.stroke();
            c.restore();
        }
        sphereScan(false);
        function paintMeshEdge(i,j){
            const a=pos[i],b=pos[j],depth=(a.z+b.z+2)/4;
            const pulse=signal&&networkAge>=0&&networkAge<1.4&&ev.chain.some((n,k)=>k<ev.chain.length-1&&((n===i&&ev.chain[k+1]===j)||(n===j&&ev.chain[k+1]===i))&&Math.abs(networkAge-(k*.23+.18))<.24);
            const k=computeChain.findIndex((n,k)=>k<computeChain.length-1&&((n===i&&computeChain[k+1]===j)||(n===j&&computeChain[k+1]===i)));
            const local=k<0?0:computeGain*Math.max(0,1-Math.abs(computeAge-(k*.23+.18))/.26);
            const light=lightAt((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
            const alpha=(.14+.69*Math.pow(depth,1.20))*light;
            const weight=.46+.43*Math.pow(depth,1.25);
            line([[a.x,a.y],[b.x,b.y]],pulse?sourceColor:local>.15?computeColor:depth>.52?'#b8f4ff':'#469bc4',pulse?1.12:weight+local*.28,pulse?.98:Math.min(1,Math.max(alpha,local*.76)));
        }
        function paintMeshNode(p,i){
            const node=nodes[i],depth=(p.z+1)/2;
            const k=ev.chain.indexOf(i);
            const wave=signal&&networkAge>=0&&k>=0?Math.max(0,1-Math.abs(networkAge-(k*.23+.08))/.28):0;
            const localK=computeChain.indexOf(i);
            const local=localK<0?0:computeGain*Math.max(0,1-Math.abs(computeAge-(localK*.23+.08))/.26)*.72;
            const twinkle=phase>0?Math.pow(Math.max(0,Math.sin(t*(.96+(i%7)*.12)+node.flicker)),18)*.22:0;
            const pulse=Math.max(wave,local,twinkle);
            const size=node.size*(.83+.46*depth)+pulse*.62;
            if(wave>.30){c.shadowColor=sourceColor;c.shadowBlur=2.0+wave*2;}
            else if(local>.30){c.shadowColor=computeColor;c.shadowBlur=1.5+local;}
            const light=lightAt(p.x,p.y,p.z);
            dot(p.x,p.y,size,wave>.25?sourceColor:local>.22?computeColor:depth>.52?'#d1faff':'#59b1d1',Math.min(1,node.bright*(.43+.65*Math.pow(depth,1.1))*light+pulse*.78));
            c.shadowBlur=0;
        }
        // Painter's depth order combines nodes and edges so distant nodes never
        // always overpaint the near mesh. All 128 nodes remain in the model.
        const meshPrimitives=edges.map(([i,j])=>({z:(pos[i].z+pos[j].z)/2,i,j}))
            .concat(pos.map((p,i)=>({z:p.z,i,j:-1}))).sort((a,b)=>a.z-b.z);
        // Two very thin tinted volume slices sit between back and front mesh
        // primitives. They gently absorb the rear light, not blur the front.
        // The brighter full-volume halo remains behind every primitive.
        function depthVeil(strength){
            const membrane=c.createRadialGradient(x-r*.15,y-r*.19,1,x,y,r);
            membrane.addColorStop(0,'rgba(21,55,73,'+(strength*.98)+')');
            membrane.addColorStop(.55,'rgba(18,45,65,'+(strength*.86)+')');
            membrane.addColorStop(.86,'rgba(14,38,58,'+(strength*.51)+')');
            membrane.addColorStop(1,'rgba(14,38,58,0)');
            dot(x,y,r,membrane,1);
        }
        let layer=0;
        for(const part of meshPrimitives){
            if(layer===0&&part.z>=-.22){depthVeil(.13);layer++;}
            if(layer===1&&part.z>=.22){depthVeil(.12);layer++;}
            if(part.j<0)paintMeshNode(pos[part.i],part.i);
            else paintMeshEdge(part.i,part.j);
        }
        sphereScan(true);
        satelliteOrbit(true);satelliteNode(true);
        // The HTML label acknowledges arrival, not a real data refresh or command.
        c.restore();
        return {color:sourceColor,ack};
    }


    function drawDigitalCluster(cv, values, states, tones, p=1, sel=-1, phase=0){
    const names=["River","Voyage","Boat"],pi=Math.PI;
    const c=cv.getContext('2d'),white='#f3fbff',grey='#9bb2ca'
    const clusterScale=cv.width/400;
    c.setTransform(clusterScale,0,0,clusterScale,0,-17*clusterScale)
    function txt(s,x,y,size,ink=white,bold=600,align='center',max=360){c.font=bold+' '+size+'px "DejaVu Sans",system-ui,sans-serif';c.fillStyle=ink;c.textAlign=align;c.fillText(typeof rwTranslate === "function" ? rwTranslate(s) : s,x,y,max)}
    function path(pts,color,width=1,fill){c.beginPath();for(let [x,y] of pts)c.lineTo(x,y);c.strokeStyle=color;c.lineWidth=width;if(fill){c.fillStyle=fill;c.fill()}c.stroke()}
    function arc(x,y,r,a,b,col,w){c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
    function dot(x,y,r,col){c.beginPath();c.arc(x,y,r,0,2*pi);c.fillStyle=col;c.fill()}
    let bg=c.createRadialGradient(200,115,8,200,116,243);bg.addColorStop(0,'#103043');bg.addColorStop(.6,'#081b2b');bg.addColorStop(1,'#05111e')
    c.fillStyle=bg;c.fillRect(0,0,400,231)
    rwDrawActiveScan(c,1,18,398,212,phase);

    let point=(x,y,r,a)=>[x+r*Math.cos(a),y+r*Math.sin(a)]
    // Synthetic voyage pulse. The left probe draws the current sample; older
    // samples travel right and fade. Reuses the visible-only cluster clock.
    function voyagePulse(x,y,r,score,col){
    if(!Number.isFinite(score))return;
    const rank=Math.max(0,HEALTH_STATUS_TABLES.voyage.findIndex(row=>score>=row.min));
    const speed=[35,38,42,46,50][rank],basePeriod=[2.55,2.32,2.05,1.82,1.58][rank];
    const amplitude=[18,20,23,25,27][rank],variation=[.18,.27,.38,.49,.60][rank];
    const shape=[[0,0],[.13,0],[.20,.13],[.27,0],[.35,0],[.41,-.16],[.48,1],[.55,-.43],[.62,0],[.70,0],[.80,.20],[.89,0],[1,0]];
    const inner=r-17,left=x-inner+14,right=x+inner-1,baseline=y+2;
    const hash=n=>{const h=Math.sin(n*127.1+19.19)*43758.5453;return h-Math.floor(h)};
    function sample(t){
        const s=t/basePeriod;
        // Smoothly vary beat timing without jumping or repeating a short loop.
        const clock=s+variation*(.47*Math.sin(s*.93)+.27*Math.sin(s*1.72)+.21*Math.sin(s*.31));
        const beat=Math.floor(clock),u=clock-beat;
        const skew=(hash(beat+43)*2-1)*variation*.25;
        const q=Math.max(0,Math.min(1,u+skew*Math.sin(Math.PI*u)));
        let k=1;while(k<shape.length-1&&q>shape[k][0])k++;
        const [a,b]=shape[k-1],[d,e]=shape[k];
        const v=b+(e-b)*(q-a)/(d-a);
        const gain=1+(hash(beat+101)*2-1)*variation*.42;
        const drift=Math.sin(t*.85)*variation*1.8;
        return baseline-v*amplitude*gain+drift;
    }
    c.save();
    c.beginPath();c.arc(x,y,inner,0,2*pi);c.clip();
    c.globalAlpha=.075;
    for(let n=-5;n<=5;n++){
        path([[x-inner,y+n*11],[x+inner,y+n*11]],col,.55);
        path([[x+n*11,y-inner],[x+n*11,y+inner]],col,.55);
    }
    // Faint vertical measuring rail; the glowing probe travels only along it.
    c.globalAlpha=.13;path([[left,y-inner+5],[left,y+inner-5]],col,.7);
    const pts=[];
    for(let px=left;px<=right;px+=1)pts.push([px,sample(phase-(px-left)/speed)]);
    c.globalAlpha=1;c.lineJoin="round";c.lineCap="round";
    const trail=c.createLinearGradient(left,0,right,0);
    trail.addColorStop(0,col+"99");trail.addColorStop(.18,col+"66");
    trail.addColorStop(.48,col+"38");trail.addColorStop(.80,col+"20");trail.addColorStop(1,col+"00");
    path(pts,trail,1.25);
    const py=sample(phase);
    c.shadowColor=col;c.shadowBlur=5;
    c.globalAlpha=.55;dot(left,py,3.0,col);
    c.shadowBlur=0;c.globalAlpha=.95;dot(left,py,1.65,"#e9fff9");
    c.restore();
    }
    function dial(i,x,y,r,major){
    let col=tones[i],v=(Number.isFinite(values[i])?Math.max(0,Math.min(100,values[i])):0)*p/100,a=.74*pi,b=2.26*pi,q=a+v*(b-a)
    let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#0d2334');g.addColorStop(.88,'#051422');g.addColorStop(1,col+'28')
    dot(x,y,r,g);
    if(major&&i===1)voyagePulse(x,y,r,values[i],col);
    arc(x,y,r+1,0,pi*2,sel===i?col:'#224158',1)
    arc(x,y,r-6,a,b,'#223e51',major?6:4.5)
    c.shadowColor=col;c.shadowBlur=10;if(v>0)arc(x,y,r-6,a,q,col,major?5:3.4);c.shadowBlur=0
    for(let j=0;j<=50;j++){let t=a+(b-a)*j/50;path([point(x,y,r-11,t),point(x,y,r-(j%5?13:16),t)],j/50<=v?col+'b5':'#436176',j%5?.6:1.2)}
    if(Number.isFinite(values[i])){
    if(phase && v>0){let h=a+((phase*.85)%(q-a+.35));let lo=Math.max(a,h-.35),hi=Math.min(q,h);if(hi>lo)arc(x,y,r-6,lo,hi,'#e4ffff',major?5:3)}
    c.shadowColor=col;c.shadowBlur=phase?7+6*(1+Math.sin(phase*2.3)):0;dot(...point(x,y,r-6,q),2.5,white);c.shadowBlur=0
    }
    txt(Number.isFinite(values[i])?Math.round(values[i]*p):"—",x,y+7,major?39:r*.53,white,700)
    txt(names[i].toUpperCase(),x,y+(major?26:21),major?12:10,col,700)
    }
    function wing(i){
    c.save();if(i===2){c.translate(400,0);c.scale(-1,1)}
    let co=tones[i],f=(Number.isFinite(values[i])?Math.max(0,Math.min(100,values[i])):0)*p/100
    path([[12,96],[88,96],[127,67],[160,67]],co+'66',1)
    path([[12,169],[90,169],[132,184],[170,184]],'#2d5367',1)
    for(let j=0;j<24;j++){
    let x=14+4.65*j,y=158-Math.max(0,j-14)*1.5
    let lit=j/24<f
    const glow=lit&&phase?Math.max(0,1-Math.abs(j-((phase*8+i*4)%(24*f+5)))/3):0
    c.shadowBlur=lit?5+glow*8:0;c.shadowColor=co
    path([[x,y],[x+2.5,y-8-j*.4]],glow>.4?'#e9ffff':lit?co:'#2a4657',3)}
    c.restore()
    let x=i===0?57:343
    txt(names[i].toUpperCase(),x,84,11,co,700)
    txt(Number.isFinite(values[i])?Math.round(values[i]*p):"—",x,136,34,white,700)
    }
    for(let j=0;j<18;j++)path([[12,101+j*3],[388,101+j*3]],'#16354b',.55)
    wing(0);wing(2)
    arc(200,120,75,0,pi*2,'#284859',1)
    dial(1,200,120,69,true)
    const mateAck=rwDrawFirstMate(c, phase, tones, values);
    states.forEach((state,i)=>{
    let x=[66,200,334][i],words=[]
    for(const word of (typeof rwTranslate === "function" ? rwTranslate(state) : state).split(' ')){
    if(!words.length||words.at(-1).length+word.length>18)words.push(word)
    else words[words.length-1]+=' '+word
    }

    if(sel===i)path([[x-28,226],[x+28,226]],tones[i],2)
    words.forEach((w,j)=>txt(w,x,words.length>1?199+j*12:210,10.5,tones[i],700,'center',125))
    })
    return mateAck;
    }

    function renderDigitalCluster() {
        const root = document.getElementById("healthMatrixSummary");
        const detail = document.getElementById("healthMatrixDetail");
        if (!root || !detail) return;
        root.stopCluster?.();
        const config = riverwatch.calc || {};
        const keys = ["river", "voyage", "boat"];
        const values = keys.map(key => config[key + "Health"]);
        const states = [getRiverStatus(values[0]), getVoyageStatus(values[1]), getBoatStatus(values[2])];
        const tones = keys.map((key, i) => {
            if (!Number.isFinite(values[i])) return "#92a5b7";
            const rank = HEALTH_STATUS_TABLES[key].findIndex(row => values[i] >= row.min);
            return ["#54eabf", "#51e0ff", "#ffc57d", "#ffad75", "#ff7888"][rank] || "#92a5b7";
        });
        let progress = 0, phase = 0;
        let shell = root.querySelector(".rw-cluster");
        if (!shell) {
            shell = document.createElement("div");
            shell.className = "rw-cluster";
            shell.innerHTML = `<style>
    #healthMatrixSummary .health-summary-row{display:none!important}
    #healthMatrixSummary .rw-cluster{position:relative;overflow:hidden;border-radius:14px;background:#061322;width:100%;max-width:600px;margin:0 auto}
    #healthMatrixSummary .rw-cluster::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:2;box-shadow:inset 0 2px 5px #000b,inset 0 -1px 0 #688b9aaa,inset 0 0 0 1px #36505f}
    #healthMatrixSummary .rw-cluster canvas{display:block;width:100%;height:auto;aspect-ratio:400/214}
    #healthMatrixSummary .rw-first-mate-label{position:absolute;left:79.3%;top:16.36%;transform:translateY(-50%);box-sizing:border-box;padding:2px 4px;border:1px solid #315365;border-radius:5px;background:rgba(7,23,35,.36);color:#a4d4df;font:650 8px/1.1 system-ui,sans-serif;letter-spacing:.015em;white-space:nowrap;pointer-events:none;z-index:1;text-align:center;color:color-mix(in srgb,#a4d4df,var(--rw-mate-tint,#a4d4df) var(--rw-mate-ack,0%));border-color:color-mix(in srgb,#315365,var(--rw-mate-tint,#315365) var(--rw-mate-ack,0%));text-shadow:0 0 3px var(--rw-mate-glow,transparent);box-shadow:0 0 5px var(--rw-mate-glow,transparent)}
    #healthMatrixSummary .rw-cluster-targets{position:absolute;inset:0;display:grid;grid-template-columns:32% 36% 32%}
    #healthMatrixSummary .rw-cluster-targets button{appearance:none;width:100%;height:100%;background:transparent;border:0;cursor:pointer;touch-action:pan-y;min-width:0;padding:0}
    #healthMatrixSummary .rw-cluster-targets button:focus-visible{outline:2px solid #6ae9ff;outline-offset:-4px;border-radius:12px}
    #healthMatrixDetail .health-card[hidden]{display:none!important}
    #healthMatrixDetail.rw-single-health{grid-template-columns:minmax(0,1fr)!important}
    </style><canvas width="800" height="428" aria-hidden="true"></canvas>
    <span class="rw-first-mate-label" data-rw-no-translate aria-hidden="true">FIRST MATE</span>
    <div class="rw-cluster-targets"><button type="button" data-health="river"></button><button type="button" data-health="voyage"></button><button type="button" data-health="boat"></button></div>`;
            root.append(shell);
        }
        const canvas = shell.querySelector("canvas");
        if (!canvas.getContext("2d")) { shell.remove(); return; }
        const mateLabel=shell.querySelector(".rw-first-mate-label");
        let previousClusterWidth=0,previousClusterDpr=0,lastMateAck="";
        function syncClusterResolution(){
            const width=canvas.clientWidth;
            if(width<=0)return;
            const dpr=Math.min(4,Math.max(1,window.devicePixelRatio||1));
            if(width===previousClusterWidth&&dpr===previousClusterDpr)return;
            previousClusterWidth=width;previousClusterDpr=dpr;
            // Preserve the original gauge geometry with a 14px upper margin; render to physical pixels.
            // Cap allocation for mobile performance; 14 extra logical pixels above the original instruments.
            const pixels=2*Math.ceil(Math.max(800,Math.min(1600,width*dpr))/2);
            const height=Math.round(pixels*214/400);
            if(canvas.width!==pixels||canvas.height!==height){
                canvas.width=pixels;canvas.height=height;
            }
            if(mateLabel){
                mateLabel.style.fontSize=Math.max(8,Math.min(12,width*.0195)).toFixed(1)+"px";
                const fit=100-(mateLabel.offsetWidth+3)/width*100;
                mateLabel.style.left=Math.min(79.3,fit).toFixed(2)+"%";
            }
        }
        const buttons = [...shell.querySelectorAll("button")];
        const selected = () => detail.hidden ? -1 : keys.indexOf(detail.dataset.activeHealth);
        function paint(p, time=phase) {
            progress = p; phase=time;
            const current = selected();
            syncClusterResolution();
            const mateAck=drawDigitalCluster(canvas, values, states, tones, p, current, phase);
            if(mateLabel&&mateAck){
                const strength=Math.round(mateAck.ack*20)/20;
                const key=strength>0?mateAck.color+":"+strength:"idle";
                if(key!==lastMateAck){
                    lastMateAck=key;
                    mateLabel.style.setProperty("--rw-mate-tint",mateAck.color);
                    mateLabel.style.setProperty("--rw-mate-ack",Math.round(strength*100)+"%");
                    mateLabel.style.setProperty("--rw-mate-glow",strength>0?mateAck.color+Math.round(strength*125).toString(16).padStart(2,"0"):"transparent");
                }
            }
            buttons.forEach((button, i) => {
                const open = !detail.hidden && (!detail.dataset.activeHealth || detail.dataset.activeHealth === keys[i]);
                if(button.getAttribute("aria-expanded")!==String(open))button.setAttribute("aria-expanded", String(open));
                if(!button.hasAttribute("aria-controls"))button.setAttribute("aria-controls", "healthMatrixDetail");
            });
        }
        buttons.forEach((button, i) => {
            button.setAttribute("aria-label", keys[i] + " Health, " + (Number.isFinite(values[i]) ? Math.round(values[i]) : "N/A") + ", " + states[i]);
            button.onclick = () => {
                const same = !detail.hidden && detail.dataset.activeHealth === keys[i];
                setHealthMatrixOpen(!same, true, same ? "" : keys[i]);
                paint(progress);
            };
        });
        root.paintCluster = () => paint(progress);
        root.stopCluster = rwAnimateInstrument(canvas, 1450, (p, time) => paint(1-(1-p)**3, time), .15);
    }


/* Visible-only instrument animations: startup sweep followed by a decorative light pass.
   Financial values stay unchanged once the startup sweep completes. */
function rwAnimateInstrument(element, duration, paint, threshold=.15, fastFrame=null) {
    let frame=0, observer, stopped=false, elapsed=0, phase=0, last=null;
    const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)");
    // The user explicitly chose live instruments, including on mobile.
    // Reduced motion uses a lower refresh rate and slower light travel, never a frozen dial.
    function isVisible() {
        if(stopped||!element.isConnected||document.hidden)return false;
        const r=element.getBoundingClientRect();
        const vw=window.innerWidth||document.documentElement.clientWidth;
        const vh=window.innerHeight||document.documentElement.clientHeight;
        return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<vw&&r.top<vh;
    }
    function tick(now) {
        frame=0;
        if(!isVisible()){last=null;return;}
        if(last===null)last=now;
        const delta=now-last, p=Math.min(1,elapsed/duration);
        // Temporarily raise only the rolling instrument's frame rate so intermediate digits are visible.
        const interval=fastFrame?.(now)?(reduced?.matches?30:15):p<1?33:reduced?.matches?83:50;
        if(delta >= interval){
            const step=Math.min(delta,160);elapsed+=step;last=now;
            const progress=Math.min(1,elapsed/duration);
            if(progress===1)phase+=step/1000*(reduced?.matches?.75:1);
            paint(progress, phase, Math.max(0, elapsed - duration) / 1000);
        }
        frame=requestAnimationFrame(tick);
    }
    function sync(){
        if(stopped)return;
        if(isVisible()){
            if(!frame){last=null;frame=requestAnimationFrame(tick)}
        }else{
            if(frame)cancelAnimationFrame(frame);
            frame=0;last=null;
        }
    }
    paint(0,0,0);
    if(typeof IntersectionObserver!=="undefined"){
        observer=new IntersectionObserver(sync, {threshold:[0,threshold]});
        observer.observe(element);
    }
    window.addEventListener("scroll",sync,{passive:true,capture:true});
    window.addEventListener("resize",sync,{passive:true});
    window.addEventListener("pageshow",sync);
    document.addEventListener("visibilitychange",sync);
    reduced?.addEventListener?.("change",sync);
    sync();
    return ()=>{stopped=true;if(frame)cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener("scroll",sync,true);window.removeEventListener("resize",sync);window.removeEventListener("pageshow",sync);document.removeEventListener("visibilitychange",sync);reduced?.removeEventListener?.("change",sync)};
}

/* RiverWatch Navigation HUD and presentation-only language layer. */
const rwLanguageKey = "riverwatch.ui.language";
let rwLanguage = "en";
try { if (localStorage.getItem(rwLanguageKey) === "ko") rwLanguage = "ko"; } catch {}
const rwWords = new Map(Object.entries({
    "THE BOAT · KORU":"선박 · KORU", "Captain":"선장","First Officer":"일등항해사",
    "Read the Wind.":"바람을 읽어라.","Balance the Boat.":"선체의 균형을 잡아라.","Stay the Course.":"항로를 지켜라.",
    "BOOT SEQUENCE":"시스템 시작","INITIALIZING":"초기화 중","SYNCING CORE DATA":"핵심 데이터 동기화 중","SYNCING LOGBOOK":"항해일지 동기화 중","BRIDGE READY":"함교 준비 완료","SYNC FAILED":"동기화 실패","↻ RETRY":"↻ 다시 시도","ENTER BRIDGE":"함교 입장",
    "Last Sync":"최근 동기화","ONLINE":"온라인","FALLBACK":"백업","OFFLINE":"오프라인","Refresh dashboard":"새로고침",
    "Dashboard":"대시보드","Boatyard":"보트야드","Logbook":"로그북","RiverWatch navigation":"RiverWatch 페이지 이동",
    "Health Matrix":"항해 상태","Expand":"펼치기","Collapse":"접기","Tap to inspect":"상세 보기","Voyage Health":"항해 상태","River Health":"항해 환경","Boat Health":"선체 상태",
    "Current Value":"현재 평가액","Expected Value":"기대 평가액","Target Value":"목표 평가액","Target Gap":"목표 차이","TIME LEFT":"남은 시간","ETA":"예상 도착",
    "ENGINE POWER":"엔진 출력","FUEL":"연료","FUEL SUPPLY":"연료 공급","TRIM BALANCE":"자산 균형","RIVER FIT":"환경 적합성","Target level":"목표 수준","│ Target level":"│ 목표 수준",
    "Captain's Bridge":"선장의 함교","Captain's Note":"선장의 메모","Captain's Order":"선장의 지시","Loading captain note...":"선장 메모 로딩 중...","Loading order rationale...":"지시 사유 로딩 중...",
    "RIVER":"환경","BOAT":"선체","VOYAGE":"항해",
    "Engine Power":"엔진 출력","POWER RATIO":"출력 비율","POWER TREND":"출력 추이","REVIEW":"검토","TARGET":"목표","ON TARGET":"목표 일치","ABOVE TARGET":"목표 초과","BELOW TARGET":"목표 미달","Expected CAGR":"기대 CAGR","Required CAGR":"필요 CAGR","CAGR Gap":"CAGR 차이",
    "Trim Deck":"자산 균형","Asset Groups":"자산군","Holdings":"종목별","All Assets":"전체 보기","ALL ASSETS":"전체 자산","Portfolio Overview":"포트폴리오 현황","Portfolio allocation":"자산 배분","Waiting for portfolio data.":"평가 데이터를 기다리고 있습니다.",
    "GROWTH":"성장","CORE":"핵심","DIVIDEND":"배당","GOLD":"금","CRYPTO":"가상자산","EQUITY":"개별주식","INDIVIDUAL":"개별주식","VALUE":"평가액","P/L":"손익","WT.":"비중","GAP":"차이","MIN":"최소","MAX":"상한","GROUP MIN":"합산 최소","GROUP MAX":"합산 상한","MET":"달성","NOT MET":"미달성","NO INDIVIDUAL TARGET":"개별 목표 없음","Previous asset":"이전 자산","Next asset":"다음 자산","COST":"원금","PROFIT / LOSS":"손익","RETURN":"수익률",
    "Voyage Track":"항적 그래프","VOYAGE TRACK":"항적 그래프","Voyage Log":"항해일지","Market":"평가액","Plan":"계획","Principal":"원금","FX":"환율","Gap":"차이","LATEST":"최신","MARKET":"평가액","PEAK":"최고점","Peak":"최고점","Date":"날짜","KRW M":"백만원","Back to Latest":"최근 기록으로","Pause Scan":"스캔 일시정지","Play Scan":"스캔 재생","Refuel":"정기 급유","Extra Refuel":"추가 급유","ALL":"전체","1M":"1개월","3M":"3개월","6M":"6개월","1Y":"1년","3Y":"3년",
    "‹ Newer":"‹ 최신","Older ›":"이전 ›","No logbook entries yet.":"아직 기록이 없습니다.","Log Entry":"항해 기록","LOG":"기록","EVENT":"이벤트","LOG·WATCH":"관찰","LOG-WATCH":"관찰","LOG·REFUEL":"급유","REFUEL":"급유","EXTRA_REFUEL":"추가 급유","Latest snapshot unavailable.":"최신 기록 없음","MARKET PEAK unavailable":"최고점 기록 없음","Back to Intro":"인트로로","Back to Top":"맨 위로",
    "TAILWIND":"순풍","CALM":"잔잔함","HEADWIND":"역풍","ROUGH":"거친 파도","STORM":"폭풍","PENDING":"대기","DATA N/A":"데이터 없음","HIGHLY FAVORABLE":"매우 우호적","FAVORABLE":"우호적","CHALLENGING":"어려움","UNFAVORABLE":"비우호적","HIGHLY UNFAVORABLE":"매우 비우호적",
    "ON COURSE":"항로 유지","STABLE COURSE":"안정 항해","DRIFTING":"항로 이탈 중","COURSE CORRECTION":"항로 수정","LOST COURSE":"항로 이탈","OPTIMALLY TRIMMED":"최적 균형","PROPERLY TRIMMED":"적절한 균형","NEEDS ADJUSTMENT":"조정 필요","POORLY TRIMMED":"균형 불량","REBALANCING REQUIRED":"재균형 필요",
    "OPEN SEA REACHED":"외해 도달","TARGET DATE REACHED":"목표일 도달","OPEN SEA APPROACH":"외해 접근","MID VOYAGE":"항해 중반","EARLY VOYAGE":"항해 초반","BUILD PHASE":"선박 건조","COURSE RESET":"항로 재설정","RECOVER COURSE":"항로 복귀","ADAPT THE BOAT":"선체 조정","KEEP WATCH":"주의 관찰","OPEN SEA IN SIGHT":"외해 가시권",
    "PRESERVE COURSE":"항로 보존","RECALCULATE COURSE":"항로 재산정","CONTINUE BUILDING":"건조 지속","INCREASE EFFORT":"추진 강화","REBALANCE":"균형 조정","HOLD COURSE":"항로 유지","NO ACTION":"현 상태 유지",
    "SUFFICIENT":"충분","NEAR REQUIRED":"필요치 근접","BELOW REQUIRED":"필요치 미달","LOW POWER":"출력 부족","CRITICAL":"위험","ON PLAN":"계획 일치","NEAR PLAN":"계획 근접","BELOW PLAN":"계획 미달","SHORTFALL":"부족","NEAR TARGET":"목표 근접","OFF TARGET":"목표 이탈","OUT OF BALANCE":"균형 이탈","WITHIN RANGE":"범위 내","REDUCED MARGIN":"여유 감소","OUTSIDE RANGE":"범위 초과","ROBUST":"견고","SOUND DESIGN":"설계 양호","ACCEPTABLE":"허용","FRAGILE":"취약","UNSTABLE":"불안정","SAT":"충족","BUILD":"확충","ALIGNED":"준수","VIOLATION":"위반","STABLE":"보합","UP":"상승","DOWN":"하락","STRONG UP":"강한 상승","STRONG DOWN":"강한 하락","STRONG_UP":"강한 상승","STRONG_DOWN":"강한 하락","INCREASING":"증가","DECREASING":"감소","STRONG INCREASING":"급증","STRONG DECREASING":"급감","(STALE)":"(갱신 지연)","HIKING":"인상","CUTTING":"인하","HOLDING":"동결",
    "AI CAPEX":"AI 설비투자","NVDA DC Rev":"NVDA 데이터센터 매출","FED":"연준","BRENT":"브렌트유","Voyage Phase":"항해 단계","Current Status":"현재 상태","Voyage Start":"항해 시작","Target Arrival":"목표 도착",
    "Even the sea gets tired of fighting me.":"바다도 나와 싸우는 데 지쳤나 보다.","Suspiciously uneventful.":"수상할 만큼 평온하다.","Here we go again.":"또 시작이군.","I've had better days at sea.":"바다가 이보다는 나았던 날도 있었다.","So much for an easy voyage.":"순탄한 항해는 물 건너갔군.","The sea hasn't made up its mind yet.":"바다가 아직 마음을 정하지 못했다.",
    "She's still being built.":"아직 배를 만드는 중이다.","She's steady. For now.":"배는 안정적이다. 지금은.","She's starting to lean.":"배가 기울기 시작한다.","She's leaning way too far.":"배가 너무 많이 기울었다.",
    "We've made Open Sea.":"외해에 도달했다.","Time's up. Open Sea isn't.":"시간은 다 됐지만 외해는 아직이다.","Open Sea is finally getting closer.":"드디어 외해가 가까워진다.","Still afloat. That's something.":"아직 떠 있다. 그것만으로도 의미 있다.","And so it begins.":"이제 시작이다.","Best finish the boat before calling it a voyage.":"항해라 부르기 전에 배부터 완성하자.",
    "We've made Open Sea. Don't get clever now.":"외해에 도달했다. 이제 불필요한 조작은 하지 말자.","We missed the mark. Time to chart another course.":"목표를 놓쳤다. 새 항로를 그릴 시간이다.","She's not ready to sail yet, and she's already leaning. Keep building.":"아직 출항 준비가 안 됐고 배도 기울었다. 건조를 계속하자.","She's not ready to sail yet. Keep building.":"아직 출항할 준비가 안 됐다. 건조를 계속하자.","We're falling behind. Put some weight behind it.":"계획보다 뒤처진다. 추진력을 더하자.","She's leaning too far. Bring her back in line.":"배가 너무 기울었다. 균형을 되찾자.","Something's shifting out there. Check the waters before touching the helm.":"환경이 변하고 있다. 키를 잡기 전에 상황을 살피자.","Something doesn't add up. Check the waters before touching the helm.":"무언가 맞지 않는다. 키를 잡기 전에 상황을 살피자.","Open Sea is getting closer. Stay on course.":"외해가 가까워진다. 항로를 유지하자.","Everything's behaving itself. Best not to interfere.":"모든 것이 순조롭다. 불필요한 조작은 피하자.","No orders yet. The sea can wait.":"아직 지시가 없다. 바다는 기다려 줄 것이다."
}));
function rwTranslate(value) {
    if (rwLanguage !== "ko" || typeof value !== "string") return value;
    const s = value.trim();
    let out = rwWords.get(s);
    if (out == null) {
        if (/^\d+\s+holdings?$/i.test(s)) out = s.replace(/\s+holdings?$/i,"종목");
        else if (/^[\d,.]+ sh\.$/.test(s)) out = s.replace(/ sh\.$/,"주");
        else if (/^\d+ logs?$/.test(s)) out = s.replace(/ logs?$/,"개 기록");
        else if (/^\d+–\d+ of \d+$/.test(s)) {const m=s.match(/^(\d+–\d+) of (\d+)$/);out=m[2]+"개 중 "+m[1];}
        else if (/^(GROUP )?(MIN|MAX)\s+[\d.]+%$/.test(s)) out=s.replace(/GROUP /,"합산 ").replace(/MIN\s+/,"최소 ").replace(/MAX\s+/,"상한 ");
        else if (/^vs Plan\s/.test(s)) out=s.replace(/^vs Plan/,"계획 대비");
        else if (/^HIGH\s/.test(s)) out=s.replace(/^HIGH/,"최고");
        else if (/^REVIEW\s/.test(s)) out=s.replace(/^REVIEW/,"검토");
        else if (/^\d+y \d+m \d+d$/.test(s)) out=s.replace("y","년").replace("m","개월").replace("d","일");
        else if (/^[↑↓↗↘↙↖→—–\s]+/.test(s)) {const m=s.match(/^([↑↓↗↘↙↖→—–\s]+)(.*)$/); if(rwWords.has(m[2]))out=m[1]+rwWords.get(m[2]);}
        else if (s.includes(" · ")) out=s.split(" · ").map(x=>rwWords.get(x)||x).join(" · ");
    }
    return out == null ? value : value.replace(s,out);
}
// Preserve original DOM text, including raw log titles and messages.
// The translator never writes to riverwatch data or the storage of portfolio values.
const rwTextStore = new WeakMap();
let rwObserver, rwLocalizationPending = false;
function rwLocalizeDOM() {
    rwObserver?.disconnect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
        const parent=node.parentElement;
        if (!parent || parent.closest("script,style,canvas,.timeline-title,.timeline-note,[data-rw-no-translate]")) continue;
        const known=rwTextStore.get(node);
        const original=known && node.data===known.shown ? known.original : node.data;
        const shown=rwTranslate(original);
        if(shown!==node.data)node.data=shown;
        rwTextStore.set(node,{original,shown});
    }
    rwObserver?.observe(document.body,{subtree:true,childList:true,characterData:true});
}
function rwSetLanguage(lang) {
    rwLanguage=lang==="ko"?"ko":"en";
    document.documentElement.lang=rwLanguage;
    try{localStorage.setItem(rwLanguageKey,rwLanguage)}catch{}
    document.querySelectorAll("[data-rw-lang]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.rwLang===rwLanguage)));
    rwLocalizeDOM();
    if(typeof rwScopeLocalize==='function')rwScopeLocalize();
    const refresh=document.getElementById("refreshDashboardBtn");if(refresh){refresh.setAttribute("aria-label",rwTranslate("Refresh dashboard"));refresh.title=rwTranslate("Refresh dashboard");}
    document.querySelector("#boatyardPage .engine-power-hero canvas")?.rwRepaint?.();
    document.getElementById("healthMatrixSummary")?.paintCluster?.();
    document.getElementById("trimDeckList")?.rwRepaint?.();
    document.getElementById("logbookChart")?.rwRepaint?.();
}
function rwInitLocalization() {
    rwObserver = new MutationObserver(()=>{
        if (rwLocalizationPending) return;
        rwLocalizationPending=true;
        queueMicrotask(()=>{rwLocalizationPending=false;rwLocalizeDOM();});
    });
    rwSetLanguage(rwLanguage);
}

const rwHudStates = {
    TAILWIND:{color:"#52e3be",dir:1,speed:.85,amp:5,rough:.08,eddyCount:2,eddyStrength:3.3,eddyScale:.27,eddySpin:.65,radarCount:3,radarRpm:7,radarDrift:.70},
    CALM:{color:"#69c9ec",dir:1,speed:.19,amp:2,rough:.025,eddyCount:1,eddyStrength:1.65,eddyScale:.18,eddySpin:.30,radarCount:2,radarRpm:4,radarDrift:.34},
    HEADWIND:{color:"#f8c477",dir:-1,speed:.85,amp:10,rough:.21,eddyCount:2,eddyStrength:6.2,eddyScale:.40,eddySpin:1.0,radarCount:5,radarRpm:10,radarDrift:1},
    ROUGH:{color:"#ffad72",dir:-1,speed:1.35,amp:19,rough:.48,eddyCount:3,eddyStrength:9.12,eddyScale:.55,eddySpin:1.5,radarCount:7,radarRpm:16,radarDrift:1.55},
    STORM:{color:"#ff7786",dir:-1,speed:2.1,amp:32,rough:.84,eddyCount:4,eddyStrength:26.88,eddyScale:.78,eddySpin:2.2,radarCount:10,radarRpm:24,radarDrift:2.25}
};
// Trend is an independent visual channel; weather continues to own roughness and radar.
const rwHudTrends = {
    STRONG_UP:{color:"#b2eb56",angle:-40,speed:65,count:18,spread:9,symbol:"⇈",label:"STRONG UP"},
    UP:{color:"#60dfbd",angle:-20,speed:41,count:12,spread:7,symbol:"↑",label:"UP"},
    STABLE:{color:"#b8cc69",angle:0,speed:17,count:8,spread:5,symbol:"→",label:"STABLE"},
    DOWN:{color:"#f8c479",angle:160,speed:41,count:12,spread:7,symbol:"↓",label:"DOWN"},
    STRONG_DOWN:{color:"#ff9770",angle:140,speed:65,count:18,spread:9,symbol:"⇊",label:"STRONG DOWN"}
};
function rwCreateHudTrendFlow(random=Math.random) {
    let particles=[],lastTravel=null,lastTrend=null,lastW=0,lastH=0;
    const between=(lo,hi)=>lo+(hi-lo)*random();
    function spawn(tr,range,h,q,initial) {
        return {progress:initial?random()*range:-between(3,44)*q,
            yCenter:between(-.08,1.08)*h,a:(tr.angle+between(-tr.spread,tr.spread))*Math.PI/180,
            speed:between(.68,1.32),length:between(11,24)*q,tip:between(3.6,5.8)*q,
            opacity:between(.36,.77),phase:between(0,Math.PI*2),curve:between(-5,5)*q};
    }
    return function(w,h,trend,travel){
        const q=h/280,from=w*.43-18*q,to=w+22*q,range=to-from;
        if(lastTrend!==trend||lastW!==w||lastH!==h||lastTravel===null) {
            particles=Array.from({length:trend.count},()=>spawn(trend,range,h,q,true));
            lastTrend=trend;lastW=w;lastH=h;lastTravel=travel;
        }
        const delta=Math.max(0,travel-lastTravel)*q;
        lastTravel=travel;
        return particles.map((p,i)=>{
            p.progress+=delta*p.speed;
            if(p.progress>range) {
                const extra=p.progress-range;
                p=particles[i]=spawn(trend,range,h,q,false);
                p.progress+=Math.min(extra,range*.1);
            }
            const x=Math.cos(p.a)>0?from+p.progress:to-p.progress;
            const u=p.progress/range,phase=p.phase+u*Math.PI*2;
            const y=p.yCenter+Math.tan(p.a)*(x-(from+to)*.5)+p.curve*Math.sin(phase);
            const direction=Math.cos(p.a)>0?1:-1;
            const slope=Math.tan(p.a)+p.curve*Math.cos(phase)*Math.PI*2/range*direction;
            const a=Math.atan(slope)+(direction<0?Math.PI:0);
            const visibility=Math.max(0,Math.min(1,p.progress/(30*q),(range-p.progress)/(30*q)));
            return {x,y,a,alpha:visibility*p.opacity,length:p.length,tip:p.tip};
        });
    };
}
// Decorative relative traffic only; no AIS, actual vessels or market-data meaning.
// Draw live positions. Only crossings of the rotating beam trigger a highlight.
function rwCreateHudRadarTraffic(random=Math.random) {
    const tau=Math.PI*2,edge=.94;
    const mod=a=>((a%tau)+tau)%tau;
    const signed=a=>mod(a+Math.PI)-Math.PI;
    let tracks=[],nextId=0,lastTime=null,lastScan=null,lastContact=-Infinity;
    const approachChance={ROUGH:.15,STORM:.33};
    const contactCooldown={ROUGH:10.0,STORM:4.6};
    const position=p=>({x:p.vx*p.distance-p.vy*p.offset,y:p.vy*p.distance+p.vx*p.offset});
    function spawn(drift,initial=false,weather="CALM") {
        const heading=random()*tau,vx=Math.cos(heading),vy=Math.sin(heading);
        const hazard=approachChance[weather]>0 && random()<approachChance[weather];
        const offset=(hazard?.055+random()*.105:random()<.55?.33+random()*.15:.55+random()*.27)*(random()<.5?-1:1);
        const half=Math.sqrt(edge*edge-offset*offset);
        return {id:++nextId,vx,vy,offset,half,distance:initial?(random()*2-1)*half:-half,
            speed:(.09+.035*drift)*(.8+random()*.4),hitTime:-Infinity,hazard,contacted:false,contactTime:-Infinity};
    }
    return function(count,time,scan,drift,weather="CALM") {
        const initial=lastTime===null,dt=initial?0:Math.max(0,time-lastTime);
        const advance=initial||dt===0?0:mod(scan-lastScan);
        lastTime=time;lastScan=scan;
        const previousScan=scan-advance;
        tracks=tracks.filter(p=>{
            const before=position(p);
            p.distance+=p.speed*dt;
            if(p.distance>=p.half)return false;
            if(dt>0){
                const after=position(p),a0=Math.atan2(before.y,before.x),a1=Math.atan2(after.y,after.x);
                // A decorative collision only when an inbound close-pass actually reaches the bow zone.
                if(p.hazard&&!p.contacted&&Math.hypot(before.x,before.y)>.18&&Math.hypot(after.x,after.y)<=.18){
                    p.contacted=true;
                    if(contactCooldown[weather]&&time-lastContact>=contactCooldown[weather]){
                        p.contactTime=time;lastContact=time;
                    }
                }
                const phase=mod(previousScan-a0),relative=advance-signed(a1-a0);
                // Compare relative angular motion so targets moving across the beam are detected too.
                if((relative>0&&phase+relative>=tau)||(relative<0&&phase+relative<=0)){
                    const fraction=((relative>0?tau:0)-phase)/relative;
                    p.hitTime=time-dt+dt*fraction;
                }
            }
            return true;
        });
        if(tracks.length>count)tracks.length=count;
        while(tracks.length<count)tracks.push(spawn(drift,initial,weather));
        return tracks.map(p=>{
            const {x,y}=position(p),radius=Math.hypot(x,y),age=time-p.hitTime;
            const fade=Math.max(0,Math.min(1,(edge-radius)/.08));
            return {id:p.id,x,y,angle:Math.atan2(y,x),radius,fade,glow:Math.exp(-age*4),contact:dt>0&&p.contactTime===time};
        });
    };
}
// The fixed compass provides the reference: trend sets the illustrative heading,
 // while weather independently controls oscillation. Neither is actual navigation.
function rwHudTrendHeading(trend) {
    return ({STRONG_UP:-45,UP:-22.5,STABLE:0,DOWN:22.5,STRONG_DOWN:45}[trend]??0)*Math.PI/180;
}
function rwHudApproachHeading(current,trend,dt) {
    return current+(rwHudTrendHeading(trend)-current)*(1-Math.exp(-Math.max(0,dt)*2.7));
}
// Irregular weather loads on the illustrative bow. No periodic pendulum or financial meaning.
function rwCreateHudHeadingMotion(random = Math.random) {
    const rad = Math.PI / 180;
    const profiles = {
        CALM:     {cap:.35, power:.35, attack:[.9,1.9], hold:[.2,.9], recovery:[1.8,4.0], gap:[1.2,3.8], tremor:.02, spring:9, damping:6},
        TAILWIND: {cap:1.6, power:.65, attack:[.6,1.4], hold:[.25,1.1], recovery:[1.4,3.2], gap:[.8,2.7], tremor:.07, spring:11, damping:7},
        HEADWIND: {cap:5, power:.8, attack:[.38,.9], hold:[.25,1.1], recovery:[1.2,2.7], gap:[.55,2.0], tremor:1.0, burst:[.16,.35], spring:14, damping:7.5},
        ROUGH:    {cap:15, power:.95, attack:[.16,.58], hold:[.35,1.15], recovery:[.85,2.5], gap:[.15,1.1], tremor:5.8, burst:[.40,.75], spring:19, damping:8.5},
        STORM:    {cap:45, power:1, attack:[.12,.42], hold:[.45,1.45], recovery:[.9,2.8], gap:[.08,.85], tremor:11, burst:[.65,1.15], spring:25, damping:9.4}
    };
    const range = ([a,b]) => a + (b-a)*random();
    const smooth = x => { x=Math.max(0,Math.min(1,x)); return x*x*(3-2*x); };
    let state=null, p=profiles.CALM, elapsed=0, event=null, side=random()<.5?-1:1;
    let angle=0, velocity=0, heave=0, tremor=0, noise=0, nextNoise=0;
    let impact=null, impactGlow=0;
    function newEvent() {
        // Waves arrive in groups; repeated impacts can push in the same direction.
        if(random()<.35)side=-side;
        const force=p.cap*p.power*(.48+.52*random());
        return {attack:range(p.attack), hold:range(p.hold), recovery:range(p.recovery), gap:range(p.gap),
            force:force*side, lift:(random()*2-1), impact:.7+.3*random(),
            burst:p.burst?range(p.burst):.18};
    }
    return (nextState, dt, contact=0) => {
        if(nextState!==state) {
            state=nextState; p=profiles[state]||profiles.CALM;
            event=newEvent(); elapsed=0; nextNoise=0;
            // Preserve the current angle and inertia; changing state never snaps the bow.
        }
        if(contact&&(state==="ROUGH"||state==="STORM")){
            const storm=state==="STORM";
            impact={age:0, duration:storm?1.05+.65*random():.60+.4*random(),
                force:0.5*(storm?17+7*random():7+5*random())*Math.sign(contact),
                tremor:0.5*(storm?15+5*random():8+3*random())};
            velocity+=impact.force*2.0;
            nextNoise=0;
        }
        let remaining=Math.max(0,Math.min(.2,dt||0));
        while(remaining>1e-8) {
            const h=Math.min(.02,remaining); remaining-=h; elapsed+=h;
            const span=event.attack+event.hold+event.recovery+event.gap;
            if(elapsed>=span) { elapsed-=span; event=newEvent(); }
            const a=event.attack, peak=a+event.hold, end=peak+event.recovery;
            // A fast shove, a variable load hold, then a much slower loss of force.
            const load=elapsed<a?smooth(elapsed/a):elapsed<peak?1:elapsed<end?1-smooth((elapsed-peak)/event.recovery):0;
            // Visible impact chatter: rapid reversals at irregular intervals, followed by decay.
            // The longer gust still drives the slow inertial deflection independently.
            const burstEnd=a+event.burst;
            const kick=elapsed<burstEnd?smooth(elapsed/.045)*(1-smooth((elapsed-a*.55)/(burstEnd-a*.55))):0;
            nextNoise-=h;
            if(nextNoise<=0) {
                noise=(noise>0?-1:1)*(.65+.35*random());
                nextNoise=.065+.07*random();
            }
            let recoil=0, shock=0;
            if(impact){
                impact.age+=h;
                impactGlow=impact.age<impact.duration?smooth(impact.age/.055)*(1-smooth((impact.age-.08)/(impact.duration-.08))):0;
                recoil=impact.force*impactGlow;
                shock=impact.tremor*impactGlow;
                if(impact.age>=impact.duration)impact=null;
            }else impactGlow=0;
            const noiseTarget=Math.min(23,p.tremor*event.impact*kick+shock)*noise;
            tremor+=(noiseTarget-tremor)*(1-Math.exp(-h*36));
            const target=event.force*load+recoil;
            velocity+=((target-angle)*p.spring-velocity*p.damping)*h;
            angle+=velocity*h;
            heave+=(event.lift*load-heave)*(1-Math.exp(-h*3.2));
        }
        return {angle:Math.max(-45,Math.min(45,angle+tremor))*rad, heave, shake:tremor, impactGlow};
    };
}
let rwHud;
function initRiverWatchHud() {
    const header=document.querySelector("#dashboard .topbar");
    if(!header||header.classList.contains("rw-hud"))return;
    header.classList.add("rw-hud");
    header.innerHTML=`<canvas class="rw-hud-art" aria-hidden="true"></canvas>
    <div class="rw-hud-brand" data-rw-no-translate><img src="icons/koru-mark.svg" alt=""><div><span>RV Koru</span><strong>RiverWatch</strong></div></div>
    <div class="rw-hud-status"><div class="rw-hud-weather"><i></i><span id="rwHudState">CALM</span></div><div class="rw-hud-trend"><span id="rwHudTrendSymbol" aria-hidden="true">→</span><span id="rwHudTrend">STABLE</span></div></div>
    <div class="rw-hud-sync"><span class="rw-hud-sync-label">Last Sync</span><time id="lastSync">--</time><button id="refreshDashboardBtn" type="button" aria-label="Refresh dashboard" title="Refresh dashboard" onclick="refreshDashboard()">↻</button></div>
    <div class="rw-hud-controls"><span id="dataSource">FALLBACK</span><span class="rw-hud-language" role="group" aria-label="Language" data-rw-no-translate><button type="button" data-rw-lang="en" aria-label="English">EN</button><button type="button" data-rw-lang="ko" aria-label="한국어">KR</button></span></div>
    <span id="syncDetail" class="rw-hud-detail"></span>`;
    const style=document.createElement("style");
    style.textContent=`
#dashboard .topbar.rw-hud{position:relative!important;display:block!important;box-sizing:border-box!important;isolation:isolate!important;height:clamp(148px,38vw,228px)!important;min-height:148px!important;max-height:228px!important;padding:0!important;overflow:hidden!important;border:1px solid #36596b!important;border-radius:16px!important;background:#081725!important;text-align:left!important}
#dashboard .rw-hud:before,#dashboard .rw-hud:after{display:none!important}
#dashboard .rw-hud>.rw-hud-art{position:absolute!important;display:block!important;z-index:0!important;inset:0;width:100%;height:100%;pointer-events:none}
#dashboard .rw-hud>.rw-hud-brand,#dashboard .rw-hud>.rw-hud-status,#dashboard .rw-hud>.rw-hud-sync,#dashboard .rw-hud>.rw-hud-controls{position:absolute!important;z-index:2!important;display:flex!important;align-items:center;color:#eaf7ff;min-width:0;margin:0!important}
#dashboard .rw-hud-brand{left:4.2%;top:16%;gap:7px}
#dashboard .rw-hud-brand img{width:clamp(29px,7vw,47px);height:clamp(29px,7vw,47px);object-fit:contain}
#dashboard .rw-hud-brand div{display:flex;flex-direction:column;gap:0;line-height:1.12}
#dashboard .rw-hud-brand span{font-size:clamp(10px,2.9vw,15px);font-weight:650;color:#9eb6c8}
#dashboard .rw-hud-brand strong{font-size:clamp(19px,5.2vw,35px);font-weight:780;letter-spacing:-.035em;white-space:nowrap}
#dashboard .rw-hud-status{left:4.5%;top:49%;gap:6px;flex-wrap:nowrap!important;max-width:66%;white-space:nowrap;align-items:center!important}
#dashboard .rw-hud-status>.rw-hud-weather,#dashboard .rw-hud-status>.rw-hud-trend{display:inline-flex!important;position:static!important;align-items:center!important;flex:none;gap:5px;box-sizing:border-box;margin:0!important;padding:4px 7px;border-radius:5px;line-height:1.1;font-size:clamp(10px,2.6vw,14px);font-weight:750;white-space:nowrap;min-height:22px}
#dashboard .rw-hud-weather{border:1px solid var(--rw-hud-tone,#69c9ec);color:var(--rw-hud-tone,#69c9ec)!important;background:color-mix(in srgb,var(--rw-hud-tone,#69c9ec) 10%,#0a1b2a)}
#dashboard .rw-hud-trend{border:1px solid var(--rw-hud-trend-tone,#b8cc69);color:var(--rw-hud-trend-tone,#b8cc69)!important;background:color-mix(in srgb,var(--rw-hud-trend-tone,#b8cc69) 9%,#0a1b2a)}
#dashboard .rw-hud-trend #rwHudTrendSymbol{display:inline-block!important;font-size:1.17em;line-height:1;font-weight:800}
@media(max-width:360px){#dashboard .rw-hud-status{gap:4px;max-width:70%}#dashboard .rw-hud-status>.rw-hud-weather,#dashboard .rw-hud-status>.rw-hud-trend{gap:4px;padding:4px 5px;font-size:9px}}
#dashboard .rw-hud-weather i{display:block!important;flex:none;width:6px;height:6px;background:currentColor;border-radius:50%}
#dashboard .rw-hud-sync{left:4.5%;bottom:8%;gap:4px;align-items:center!important;flex-flow:row nowrap!important;white-space:nowrap;font-size:clamp(9px,2.45vw,13px);line-height:1.2;color:#9bb1c2!important}
#dashboard .rw-hud-sync time{font-variant-numeric:tabular-nums} #dashboard .rw-hud-sync>span,#dashboard .rw-hud-sync>time{display:block!important;align-self:center!important;margin:0!important;padding:0!important;line-height:1.2!important;flex:none}
#dashboard .rw-hud-sync #refreshDashboardBtn{display:flex!important;position:static!important;align-items:center;justify-content:center;border:1px solid #355569!important;border-radius:50%;padding:0!important;margin:0 0 0 2px!important;align-self:center!important;flex:0 0 19px!important;width:19px!important;height:19px!important;min-width:19px!important;min-height:19px!important;box-sizing:border-box!important;color:#a5cfdf;background:#0a1c2b;font-size:13px!important;line-height:1;box-shadow:none}
#dashboard .rw-hud-sync #refreshDashboardBtn.refreshing{animation:rwHudRotate .9s linear infinite}
@keyframes rwHudRotate{to{transform:rotate(360deg)}}
#dashboard .rw-hud-controls{right:3.6%;top:5%;gap:8px;font-size:clamp(9px,2.25vw,13px);font-weight:700}
#dashboard .rw-hud-controls #dataSource{font-size:inherit;color:#5ae0ae!important;display:flex;align-items:center;gap:4px}
#dashboard .rw-hud-controls #dataSource:before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}
#dashboard .rw-hud-controls #dataSource:not(.online){color:#f8bc79!important}
#dashboard .rw-hud-language{display:flex;align-items:center;gap:2px;background:#102837;border:1px solid #36566a;border-radius:6px;padding:1px}
#dashboard .rw-hud-language button{height:20px!important;min-height:20px!important;min-width:26px!important;margin:0!important;padding:0 4px!important;font-size:inherit!important;line-height:1;font-weight:750;color:#849eae;background:none;border:none;box-shadow:none;border-radius:4px;cursor:pointer}
#dashboard .rw-hud-sync #refreshDashboardBtn{position:relative!important}
#dashboard .rw-hud-sync #refreshDashboardBtn::after{content:"";position:absolute;inset:-5px;border-radius:50%}
#dashboard .rw-hud.rw-hud-visible[data-rw-weather="ROUGH"] .rw-hud-weather i{animation:rwRoughWarning 1.8s ease-in-out infinite}
#dashboard .rw-hud.rw-hud-visible[data-rw-weather="STORM"] .rw-hud-weather i{animation:rwStormWarning 1.15s ease-in-out infinite}
#dashboard .rw-hud.rw-hud-visible[data-rw-weather="ROUGH"] .rw-hud-weather{animation:rwWeatherBorder 1.8s ease-in-out infinite}
#dashboard .rw-hud.rw-hud-visible[data-rw-weather="STORM"] .rw-hud-weather{animation:rwWeatherBorder 1.15s ease-in-out infinite}
@keyframes rwRoughWarning{0%,100%{opacity:.45;box-shadow:0 0 0 0 currentColor}40%{opacity:1;box-shadow:0 0 7px 2px currentColor}}
@keyframes rwStormWarning{0%,100%{opacity:.35;box-shadow:0 0 0 0 currentColor}30%,50%{opacity:1;box-shadow:0 0 9px 3px currentColor}}
@keyframes rwWeatherBorder{0%,100%{box-shadow:none;background:color-mix(in srgb,currentColor 8%,#0a1b2a)}40%{background:color-mix(in srgb,currentColor 25%,#0a1b2a);box-shadow:0 0 10px color-mix(in srgb,currentColor 65%,transparent),inset 0 0 8px color-mix(in srgb,currentColor 22%,transparent)}}
@media(prefers-reduced-motion:reduce){#dashboard .rw-hud.rw-hud-visible[data-rw-weather="ROUGH"] .rw-hud-weather,#dashboard .rw-hud.rw-hud-visible[data-rw-weather="ROUGH"] .rw-hud-weather i{animation-duration:2.5s!important}#dashboard .rw-hud.rw-hud-visible[data-rw-weather="STORM"] .rw-hud-weather,#dashboard .rw-hud.rw-hud-visible[data-rw-weather="STORM"] .rw-hud-weather i{animation-duration:1.8s!important}}
#dashboard .rw-hud-language button[aria-pressed=true]{background:#1a4052;color:#66e1f5}
#dashboard .rw-hud-language button:focus-visible,#dashboard .rw-hud-sync button:focus-visible{outline:2px solid #6ae9ff}
#dashboard .rw-hud-detail{position:absolute!important;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media(max-width:360px){#dashboard .rw-hud-sync-label{font-size:8px}#dashboard .rw-hud-controls{gap:4px}#dashboard .rw-hud-language button{min-width:27px}#dashboard .rw-hud-brand{top:19%}}
@media(prefers-reduced-motion:reduce){#dashboard .rw-hud-sync #refreshDashboardBtn.refreshing{animation:none}}
`;
    document.head.append(style);
    const canvas=header.querySelector("canvas"), c=canvas.getContext("2d");
    if(!c)return;
    let raf=0,last=null,t=0,state="CALM",trend="STABLE",trendTravel=0,pulseTravel=0,headingAngle=0,width=1,height=1,radarAngle=-Math.PI/2;
    const radarTraffic=rwCreateHudRadarTraffic(),trendFlow=rwCreateHudTrendFlow();
    const bowMotion=rwCreateHudHeadingMotion();
    let bow=bowMotion(state,0), pendingContact=0;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    function size() {
        const rect=header.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
        width=rect.width;height=rect.height;
        const dpr=Math.min(2,devicePixelRatio||1);
        canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
        c.setTransform(dpr,0,0,dpr,0,0);draw();sync();
    }
    function draw() {
        const w=width,h=height,s=rwHudStates[state],co=s.color,q=h/280,X=w*.77,Y=h*.57,R=h*.255;
        c.clearRect(0,0,w,h);
        const bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,"#081725");bg.addColorStop(.62,"#092238");bg.addColorStop(1,"#071421");c.fillStyle=bg;c.fillRect(0,0,w,h);
        const line=(x,y,a,b,col,l=1)=>{c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=col;c.lineWidth=l;c.stroke()};
        const circle=(x,y,r,col,l=1)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=col;c.lineWidth=l;c.stroke()};
        const arrow=(x,y,a,z,col)=>{c.save();c.translate(x,y);c.rotate(a);c.beginPath();c.moveTo(z,0);c.lineTo(-z*.55,-z*.5);c.lineTo(-z*.2,0);c.lineTo(-z*.55,z*.5);c.closePath();c.fillStyle=col;c.fill();c.restore()};
        const label=(text,x,y)=>{c.fillStyle="#a5bfce";c.font="600 "+Math.max(8,12*q)+"px system-ui";c.textAlign="center";c.textBaseline="middle";c.fillText(text,x,y)};
        for(let x=0;x<w;x+=29*q)line(x,0,x,h,"#28455835",.6);
        for(let y=0;y<h;y+=29*q)line(0,y,w,y,"#28455835",.6);
        // Three depth planes: slowly breathing bathymetry, faster surface current,
        // and streaks carried along the current with independent lane velocities.
        const swell=1+s.rough*(.23*Math.sin(t*.78)+.14*Math.sin(t*1.61+.4));
        const contourMotion=.3+s.rough*.8+s.speed*.1;
        for(let layer=0;layer<2;layer++){
            const count=layer===0?9:15,spacing=layer===0?11:6.7;
            const drift=(13+layer*11)*Math.sin(t*(.17+layer*.12)*contourMotion+layer*.9);
            for(let k=0;k<count;k++){
                c.beginPath();
                for(let j=0;j<=58;j++){
                    const y=j*h/58, yy=y/q;
                    const a=yy*.017+t*.21*contourMotion+layer*.45;
                    const fold=yy*.042+k*.16-t*.29*contourMotion;
                    const ripple=yy*.063-k*.105+t*.36*contourMotion;
                    const x=w*(layer===0?.43:.49)+(k*spacing+drift+
                        (22+layer*6)*Math.sin(a)+13*swell*Math.sin(fold)+
                        (6+9*s.rough)*Math.cos(ripple))*q;
                    j?c.lineTo(x,y):c.moveTo(x,y);
                }
                c.strokeStyle=layer===0?"#244b6140":k%5===0?"#51b9d58c":"#2c87a752";
                c.lineWidth=layer===1&&k%5===0?1:.65;c.stroke();
            }
        }
        // One coherent eddy model across all five states; secondary vortices grow
        // in number and strength without replacing the original rough/storm swell.
        const eddies=Array.from({length:s.eddyCount},(_,k)=>{
            const spots=[[.66,.72],[.52,.80],[.93,.84],[.89,.27]];
            const [cx,cy]=spots[k],spin=(k%2?-1:1)*s.eddySpin*(1+k*.13);
            return {x:w*cx+Math.sin(t*.36+k*1.7)*R*(k===0?.32:.12),
                y:h*cy+Math.sin(t*.54+.8+k*1.3)*R*(k===0?.27:.10),
                scale:s.eddyScale*(k===0?1:.70),strength:s.eddyStrength*(k===0?1:.38),spin,phase:k*2.1};
        });
        const flow=(x,b)=>{
            const xx=x/q,bb=b/q,a=s.amp*swell;
            let eddy=0;
            for(const e of eddies){
                const dx=(x-e.x)/R,dy=(b-e.y)/(R*.72);
                const spread=.46+e.scale*.9;
                const envelope=Math.exp(-(dx*dx+dy*dy)/(spread*spread));
                eddy+=e.strength*envelope*Math.sin((x-e.x)/q*.12-t*e.spin+(b-e.y)/q*.065+e.phase);
            }
            return b+q*(a*Math.sin(xx*.015-t*.83*s.dir*s.speed+bb*.032)
                +a*.38*Math.sin(xx*.036-bb*.025-t*1.17*s.dir)
                +a*s.rough*.28*Math.sin(xx*.073-t*2.1*s.dir+bb*.1)
                +18*Math.exp(-Math.pow((x-X)/(R*.95),2))*Math.sin((b-Y)/q*.044)+eddy);
        };
        const start=w*.37, range=w-start+20;
        for(let k=0;k<21;k++){
            c.beginPath();const b=h*.35+k*h*.031;
            const intensity=(.68+.32*Math.sin(k*.8-t*(.24+s.speed*.16)));
            for(let j=0;j<=60;j++){const x=start+j*range/60,y=flow(x,b);j?c.lineTo(x,y):c.moveTo(x,y)}
            c.globalAlpha=.68+.32*intensity;
            c.strokeStyle=k%4===0?co+"aa":co+"35";c.lineWidth=k%4===0?1.1:.65;c.stroke();
        }
        c.globalAlpha=1;
        for(let k=0;k<80;k++){
            const laneSpeed=.7+.68*((k*17%29)/28);
            const surge=8*s.rough*Math.sin(t*1.32+k*.58);
            const shift=(t*54*s.speed*laneSpeed+surge)*s.dir*q;
            const x=start+((k*41.71*q+shift)%range+range)%range;
            const b=h*.34+(k*23.8*q)%(h*.62);
            const offset=s.rough*q*5*Math.sin(k*1.43+t*(1.2+laneSpeed));
            const y=flow(x,b)+offset, a=Math.atan2(flow(x+2,b)-flow(x-2,b),4)+(s.dir<0?Math.PI:0);
            c.globalAlpha=.62+.38*(.5+.5*Math.sin(t*(.7+laneSpeed)+k*.77));
            if(k%5===0)arrow(x,y,a,5.3*q,co+"ee");
            else line(x-Math.cos(a)*(3+s.speed*4*laneSpeed)*q,y-Math.sin(a)*(3+s.speed*4*laneSpeed)*q,x,y,co+"99",.75);
        }
        c.globalAlpha=1;
        // Rotating, partial spiral traces: subdued in calm water, larger in turbulence.
        for(const e of eddies){
            for(let k=0;k<3;k++){
                const radius=R*e.scale*(.32+k*.22),phase=-t*e.spin+k*.85+e.phase;
                c.beginPath();
                for(let j=0;j<=16;j++){
                    const u=j/16,a=phase+u*Math.PI*.78,r=radius*(.72+u*.42);
                    const x=e.x+Math.cos(a)*r*1.55,y=e.y+Math.sin(a)*r*.78;
                    j?c.lineTo(x,y):c.moveTo(x,y);
                }
                c.globalAlpha=.30+s.rough*.34;
                c.strokeStyle=co;c.lineWidth=.65+k*.11;c.stroke();
            }
        }
        c.globalAlpha=1;
        // Independent directional trend. Random properties persist for each particle's lifetime.
        const tr=rwHudTrends[trend],from=w*.43;
        c.save();c.beginPath();c.rect(from,0,w-from,h);c.clip();
        for(const point of trendFlow(w,h,tr,trendTravel)){
            if(point.y<-12*q||point.y>h+12*q)continue;
            const {x,y,a,alpha,length:L,tip}=point;
            c.globalAlpha=alpha;
            line(x-Math.cos(a)*L,y-Math.sin(a)*L,x,y,tr.color,Math.max(.8,1.45*q));
            line(x,y,x-Math.cos(a-.57)*tip,y-Math.sin(a-.57)*tip,tr.color,Math.max(.8,1.45*q));
            line(x,y,x-Math.cos(a+.57)*tip,y-Math.sin(a+.57)*tip,tr.color,Math.max(.8,1.45*q));
        }
        c.restore();
        const mask=c.createRadialGradient(X,Y,R*.15,X,Y,R*1.35);mask.addColorStop(0,"#071c2df0");mask.addColorStop(.72,"#092234cf");mask.addColorStop(1,"#09223400");c.fillStyle=mask;c.fillRect(X-R*1.4,Y-R*1.4,R*2.8,R*2.8);
        circle(X,Y,R,"#719eaf9a");circle(X,Y,R*.8,"#386f846f",.8);circle(X,Y,R*.48,"#38718c55",.8);
        for(let k=0;k<72;k++){const a=k*Math.PI/36,len=k%9===0?.12:k%3===0?.065:.03;line(X+Math.cos(a)*R*(1-len),Y+Math.sin(a)*R*(1-len),X+Math.cos(a)*R,Y+Math.sin(a)*R,k%9===0?"#bdd3dd":"#618ca17a",.8)}
        line(X-R,Y,X+R,Y,"#53748880",.7);line(X,Y-R,X,Y+R,"#53748880",.7);
        label("N",X,Y-R-10*q);label("S",X,Y+R+10*q);label("W",X-R-11*q,Y);label("E",X+R+11*q,Y);
        // Independent scan angle is integrated across weather transitions without jumping.
        const scan=radarAngle;
        c.save();c.beginPath();c.arc(X,Y,R*.94,0,Math.PI*2);c.clip();
        for(let k=0;k<20;k++){
            c.beginPath();c.moveTo(X,Y);c.arc(X,Y,R*.94,scan-(k+1)*.052,scan-k*.052);c.closePath();
            c.fillStyle=co;c.globalAlpha=.18*(1-k/20);c.fill();
        }
        c.globalAlpha=.8;line(X,Y,X+Math.cos(scan)*R*.94,Y+Math.sin(scan)*R*.94,co,Math.max(.85,1.1*q));
        // Blips enter and leave the circular radar on independent straight courses.
        const traffic=radarTraffic(s.radarCount,t,scan,s.radarDrift,state);
        for(const p of traffic)if(p.contact){
            const bearing=headingAngle+bow.angle;
            // The bow recoils away from the contacted side.
            const cross=-Math.sin(bearing)*p.x+Math.cos(bearing)*p.y;
            pendingContact=cross>=0?-1:1;
        }
        for(const p of traffic){
            const x=X+p.x*R,y=Y+p.y*R;
            const dot=Math.max(1.15,1.75*q)+p.glow*Math.max(.45,1.05*q);
            c.save();
            c.globalAlpha=(.46+.54*p.glow)*p.fade;
            c.shadowColor=co;c.shadowBlur=p.glow*Math.max(4,10*q);
            c.fillStyle=p.glow>.48?"#e1fbff":co;
            c.beginPath();c.arc(x,y,dot,0,Math.PI*2);c.fill();c.restore();
        }
        c.restore();
        const pulse=pulseTravel%1;
        c.save();c.globalAlpha=.62*(1-pulse);circle(X,Y,R*(.23+pulse*.51),"#62dfff",.75);c.restore();
        const sway=headingAngle+bow.angle;
        const bob=q*(.3+2.6*s.rough)*bow.heave;
        // Tiny transverse motion makes the high-frequency shudder visible on mobile.
        // The compass and radar remain fixed; only the bow symbol is displaced.
        const shudder=q*.72*bow.shake;
        c.save();c.shadowBlur=10*q;c.shadowColor="#59e2ff";
        arrow(X-Math.sin(sway)*shudder,Y+bob+Math.cos(sway)*shudder,sway,R*.32,"#8ce8ff");c.restore();
        const fade=c.createLinearGradient(0,0,w*.59,0);fade.addColorStop(0,"#081725");fade.addColorStop(.58,"#081725f2");fade.addColorStop(1,"#08172500");c.fillStyle=fade;c.fillRect(0,0,w*.59,h);
    }
    // The header is explicitly animated even on phones using reduced-motion settings.
    // Use gentler, lower-frame-rate motion there, not a permanently frozen scene.
    function canAnimate() {
        if(document.hidden)return false;
        const r=header.getBoundingClientRect();
        const right=r.right ?? r.width, bottom=r.bottom ?? r.height;
        const vw=window.innerWidth||document.documentElement.clientWidth||width;
        const vh=window.innerHeight||document.documentElement.clientHeight||height;
        return r.width>0&&r.height>0&&bottom>0&&right>0&&(r.top??0)<vh&&(r.left??0)<vw;
    }
    function tick(now) {
        raf=0;
        if(!canAnimate()){last=null;return;}
        const interval=reduced.matches?50:32;
        if(last===null){last=now;draw();}
        else if(now-last>=interval){
            const dt=Math.min(.15,(now-last)/1000)*(reduced.matches?.8:1);
            t+=dt;
            const s=rwHudStates[state];
            radarAngle=(radarAngle+dt*s.radarRpm*Math.PI/30)%(Math.PI*2);
            headingAngle=rwHudApproachHeading(headingAngle,trend,dt);
            bow=bowMotion(state,dt,pendingContact);pendingContact=0;
            pulseTravel+=dt*(.43+s.speed*.18);
            trendTravel+=dt*rwHudTrends[trend].speed;
            last=now;draw();
        }
        raf=requestAnimationFrame(tick);
    }
    function sync() {
        const visible=canAnimate();
        header.classList.toggle("rw-hud-visible",visible);
        if(visible){if(!raf){last=null;raf=requestAnimationFrame(tick);}}
        else if(raf){cancelAnimationFrame(raf);raf=0;last=null;}
    }
    // Do not rely solely on the observer's initial callback while the intro is visible.
    if(typeof IntersectionObserver!=="undefined")new IntersectionObserver(sync).observe(header);
    if(typeof ResizeObserver!=="undefined")new ResizeObserver(size).observe(header);
    window.addEventListener("resize",size,{passive:true});
    window.addEventListener("scroll",sync,{passive:true,capture:true});
    window.addEventListener("pageshow",sync);
    document.addEventListener("visibilitychange",sync);
    reduced.addEventListener?.("change",sync);
    header.querySelectorAll("[data-rw-lang]").forEach(b=>b.addEventListener("click",()=>rwSetLanguage(b.dataset.rwLang)));
    rwHud={update(next,nextTrend){
        state=rwHudStates[next]?next:"CALM";
        trend=rwHudTrends[nextTrend]?nextTrend:"STABLE";
        const tr=rwHudTrends[trend];
        header.style.setProperty("--rw-hud-tone",rwHudStates[state].color);
        header.style.setProperty("--rw-hud-trend-tone",tr.color);
        header.dataset.rwWeather=state;header.dataset.rwTrend=trend;
        const el=document.getElementById("rwHudState");if(el)el.textContent=state;
        const label=document.getElementById("rwHudTrend");if(label)label.textContent=tr.label;
        const symbol=document.getElementById("rwHudTrendSymbol");if(symbol)symbol.textContent=tr.symbol;
        size();sync()
    }};
    size();
}
function renderRiverWatchHud() {
    if(!rwHud)return;
    const {state,trend}=getLatestHeaderStateTrend();
    rwHud.update(state,trend);
    const source=document.getElementById("dataSource"),detail=document.getElementById("syncDetail");
    if(source&&detail)source.title=detail.textContent;
}

/* RiverWatch Voyage Initiation — the actual boot controller is unchanged. */
let rwIntroAnimation;
function initRiverWatchIntro() {
    const intro=document.getElementById("intro");
    if(!intro||intro.classList.contains("rw-intro-v2"))return;
    intro.classList.remove("koru-intro","intro-screen");
    intro.classList.add("rw-intro-v2");
    intro.innerHTML=`
      <div class="rw-intro-shell">
        <canvas class="rw-intro-art" aria-hidden="true"></canvas>
        <div class="rw-intro-langs" role="group" aria-label="Language" data-rw-no-translate>
          <button type="button" data-rw-lang="en" aria-label="English">EN</button>
          <button type="button" data-rw-lang="ko" aria-label="한국어">KR</button>
        </div>
        <div class="rw-intro-identity" data-rw-no-translate>
          <img src="icons/koru-mark.svg" alt="">
          <div class="rw-intro-vessel">RV Koru</div>
          <h1>RiverWatch</h1>
          <div class="rw-intro-version"><i></i><span>v2.0</span><a class="rw-version-link" href="./legacy/v1.2/index.html">Classic v1.2</a><i></i></div>
        </div>
        <div class="rw-intro-hero" aria-hidden="true"></div>
        <div class="rw-intro-crew">
          <div><span>Captain</span><b>NIMS</b></div>
          <div><span>First Officer</span><b>ChatGPT</b></div>
        </div>
        <div class="rw-intro-philosophy"><p>Read the Wind.</p><p>Balance the Boat.</p><p>Stay the Course.</p></div>
        <div id="bootMonitor" class="rw-intro-boot" aria-live="polite" data-state="initializing">
          <div class="rw-intro-boot-label">BOOT SEQUENCE</div>
          <div id="bootStepInit" class="rw-intro-step active"><span class="rw-intro-step-label">INITIALIZING</span><i class="rw-intro-meter" aria-hidden="true"></i><span class="boot-mark">●</span></div>
          <div id="bootStepCore" class="rw-intro-step pending"><span class="rw-intro-step-label">SYNCING CORE DATA</span><i class="rw-intro-meter" aria-hidden="true"></i><span class="boot-mark">●</span></div>
          <div id="bootStepLogbook" class="rw-intro-step pending"><span class="rw-intro-step-label">SYNCING LOGBOOK</span><i class="rw-intro-meter" aria-hidden="true"></i><span class="boot-mark">●</span></div>
          <div id="bootStepReady" class="rw-intro-step pending"><span class="rw-intro-step-label">BRIDGE READY</span><i class="rw-intro-meter" aria-hidden="true"></i><span class="boot-mark">●</span></div>
          <div id="bootFailureText" class="rw-intro-failure hidden">SYNC FAILED</div>
          <button id="bootRetryBtn" class="rw-intro-retry" type="button" onclick="retryBoot()" disabled aria-disabled="true">↻ RETRY</button>
        </div>
        <button id="enterBridgeBtn" class="rw-intro-enter" type="button" onclick="showDashboard()" disabled><span>ENTER BRIDGE</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>`;
    const css=document.createElement("style");
    css.textContent=`
#intro.rw-intro-v2{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;min-height:100vh!important;min-height:100svh!important;height:auto!important;padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))!important;overflow:visible!important;position:relative!important;text-align:center;color:#eaf8ff;font-family:Arial,Helvetica,sans-serif;background:radial-gradient(ellipse at 50% 35%,#102739 0%,#081725 52%,#080f1a 100%)!important}
#intro.rw-intro-v2.hidden{display:none!important}
#intro.rw-intro-v2::before,#intro.rw-intro-v2::after{display:none!important}
#intro.rw-intro-v2 .rw-intro-shell{width:min(100%,460px);min-width:0;position:relative;overflow:hidden;isolation:isolate;display:flex;flex-direction:column;align-items:center;gap:10px;padding:16px 18px 18px;box-sizing:border-box;border:1px solid #365b6d;border-radius:18px;background:#081b2a;box-shadow:0 8px 28px #020a1466}
#intro.rw-intro-v2 .rw-intro-art{display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0}
#intro.rw-intro-v2 .rw-intro-shell>:not(canvas){position:relative;z-index:1;width:100%;min-width:0}
#intro.rw-intro-v2 .rw-intro-langs{position:absolute!important;top:10px;right:10px;width:auto!important;display:flex;gap:2px;padding:2px;border:1px solid #38586b;border-radius:7px;background:#102837;z-index:3!important}
#intro.rw-intro-v2 .rw-intro-langs button{border:none;border-radius:4px;min-width:30px;height:27px;margin:0!important;padding:0 5px!important;box-shadow:none;background:none;color:#92aabb;font-size:11px;line-height:1;font-weight:750;cursor:pointer}
#intro.rw-intro-v2 .rw-intro-langs button[aria-pressed=true]{background:#1a4052;color:#66e1f5}
#intro.rw-intro-v2 .rw-intro-identity{display:flex;align-items:center;flex-direction:column;gap:3px;padding:1px 0 0;font-weight:700}
#intro.rw-intro-v2 .rw-intro-identity img{width:clamp(54px,16vw,76px);height:clamp(54px,16vw,76px);object-fit:contain;filter:drop-shadow(0 0 12px #5cd8d02b);margin:0}
#intro.rw-intro-v2 .rw-intro-vessel{font-size:14px;color:#9ebacb;font-weight:700;letter-spacing:.055em}
#intro.rw-intro-v2 h1{font-family:inherit;font-size:clamp(32px,9.4vw,44px);line-height:1.02;letter-spacing:-.045em;color:#edfaff;font-weight:800;padding:0;margin:0}
#intro.rw-intro-v2 .rw-intro-version{display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;font-weight:600;line-height:1.25;color:#82beca}
#intro.rw-intro-v2 .rw-intro-version i{display:block;width:42px;height:1px;background:linear-gradient(90deg,transparent,#3d849b)}
#intro.rw-intro-v2 .rw-intro-version i:last-child{transform:scaleX(-1)}
#intro.rw-intro-v2 .rw-intro-hero{height:clamp(168px,45vw,230px);flex:none}
#intro.rw-intro-v2 .rw-intro-crew{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:0;border-top:1px solid #33556b99;border-bottom:1px solid #33556b99;padding:9px 0;background:#0a1d2bd9;border-radius:6px}
#intro.rw-intro-v2 .rw-intro-crew>div{display:flex;flex-direction:column;align-items:center;gap:5px;line-height:1.12}
#intro.rw-intro-v2 .rw-intro-crew>div+div{border-left:1px solid #33556b}
#intro.rw-intro-v2 .rw-intro-crew span{color:#93b4c3;font-size:11px;font-weight:650}
#intro.rw-intro-v2 .rw-intro-crew b{color:#e9f7fd;font-size:15px;font-weight:750}
#intro.rw-intro-v2 .rw-intro-philosophy{font-size:clamp(15px,4.2vw,19px);font-weight:600;color:#dceef5;line-height:1.4;letter-spacing:-.02em;padding:1px 0}
#intro.rw-intro-v2 .rw-intro-philosophy p{margin:0;padding:0}
#intro.rw-intro-v2 .rw-intro-philosophy p:last-child{color:#88e1ec;font-weight:750}
#intro.rw-intro-v2 .rw-intro-boot{border:1px solid #335769;border-radius:12px;background:#0a1c2bea;box-shadow:inset 0 0 20px #102e3e44;padding:9px 10px 7px;text-align:left}
#intro.rw-intro-v2 .rw-intro-boot-label{color:#86b6c7;font-size:10px;font-weight:750;letter-spacing:.085em;margin:0 0 5px}
#intro.rw-intro-v2 .rw-intro-step{display:grid;grid-template-columns:minmax(0,1fr) minmax(27px,25%) 19px;align-items:center;gap:8px;min-height:26px;border-top:1px solid #26445699;color:#7d96a9;font-size:clamp(10px,2.8vw,12px);font-weight:700;line-height:1.15}
#intro.rw-intro-v2 .rw-intro-step-label{min-width:0;overflow-wrap:anywhere}
#intro.rw-intro-v2 .rw-intro-meter{height:3px;display:block;border-radius:4px;position:relative;background:#294655;overflow:hidden}
#intro.rw-intro-v2 .rw-intro-meter::after{position:absolute;content:"";inset:0;background:#54daec;transform:scaleX(0);transform-origin:left}
#intro.rw-intro-v2 .rw-intro-step.done{color:#d8f1f4}
#intro.rw-intro-v2 .rw-intro-step.done .rw-intro-meter::after{transform:scaleX(1);background:#55cdb4}
#intro.rw-intro-v2 .rw-intro-step.active{color:#70e5fa}
#intro.rw-intro-v2 .rw-intro-step.active .rw-intro-meter::after{transform:translateX(-100%) scaleX(.45);animation:rwIntroLoad 1.3s ease-in-out infinite}
#intro.rw-intro-v2 .rw-intro-step.failed{color:#ffad91}
#intro.rw-intro-v2 .rw-intro-step.failed .rw-intro-meter::after{background:#ff8f80;transform:scaleX(1)}
#intro.rw-intro-v2 .rw-intro-step .boot-mark{display:flex!important;align-items:center;justify-content:center;width:17px;height:17px;border-radius:50%;font-size:10px;line-height:1;color:#7395a7;border:1px solid #365368;margin:0;animation:none!important}
#intro.rw-intro-v2 .rw-intro-step.done .boot-mark{color:#63e2bf;border-color:#50cfad;background:#17433c}
#intro.rw-intro-v2 .rw-intro-step.active .boot-mark{color:#6de5fa;border-color:#60cce9}
#intro.rw-intro-v2 .rw-intro-step.failed .boot-mark{color:#ffa28c;border-color:#d47d69}
#intro.rw-intro-v2 .rw-intro-failure{color:#ffae91;font-size:12px;font-weight:700;padding:6px 0 2px;text-align:center}
#intro.rw-intro-v2 .rw-intro-retry{width:100%;display:block;background:#2a2630;color:#ffc2a4;border:1px solid #a17060;padding:8px 0!important;border-radius:7px;margin:5px 0 0!important;font-size:12px;cursor:pointer}
#intro.rw-intro-v2 .rw-intro-retry:disabled{display:none!important}
#intro.rw-intro-v2 .rw-intro-enter{display:flex!important;align-items:center;justify-content:center;position:relative!important;gap:10px;height:48px;min-height:48px;border-radius:10px;margin:0!important;padding:0 14px!important;width:100%;font-size:16px;letter-spacing:.05em;font-weight:800;line-height:1.15;color:#cff9ff;border:1px solid #50cede;background:linear-gradient(180deg,#174a5f,#0c2738);box-shadow:inset 0 0 18px #41dded20;cursor:pointer}
#intro.rw-intro-v2 .rw-intro-enter:not(:disabled){box-shadow:inset 0 0 18px #41dded24,0 0 12px #38d2e71e;color:#dffbff;overflow:hidden}
#intro.rw-intro-v2 .rw-intro-enter:not(:disabled)::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,#8aeaff22 48%,transparent 64%);transform:translateX(-100%);animation:rwIntroReadyPass 3s ease-in-out infinite;pointer-events:none}
@keyframes rwIntroReadyPass{0%,25%{transform:translateX(-100%)}80%,100%{transform:translateX(100%)}}
#intro.rw-intro-v2 .rw-intro-enter:disabled{color:#718d9e;background:#0f2534;border-color:#345366;cursor:wait;box-shadow:none}
#intro.rw-intro-v2 .rw-intro-enter svg{width:20px;height:20px;flex:none}
#intro.rw-intro-v2 button:focus-visible{outline:2px solid #76eafa;outline-offset:3px}
@keyframes rwIntroLoad{0%{transform:translateX(-60%) scaleX(.35)}100%{transform:translateX(110%) scaleX(.35)}}
@media(max-width:360px){#intro.rw-intro-v2 .rw-intro-shell{gap:8px;padding:13px 12px}#intro.rw-intro-v2 .rw-intro-langs{top:7px;right:7px}#intro.rw-intro-v2 .rw-intro-langs button{min-width:27px;height:25px}#intro.rw-intro-v2 .rw-intro-hero{height:150px}#intro.rw-intro-v2 .rw-intro-step{gap:5px}#intro.rw-intro-v2 .rw-intro-meter{height:3px}}
@media(max-height:690px) and (max-width:640px){#intro.rw-intro-v2 .rw-intro-shell{gap:7px;padding-top:12px;padding-bottom:12px}#intro.rw-intro-v2 .rw-intro-identity img{width:51px;height:51px}#intro.rw-intro-v2 .rw-intro-hero{height:146px}#intro.rw-intro-v2 .rw-intro-crew{padding:6px 0}#intro.rw-intro-v2 .rw-intro-step{min-height:24px}#intro.rw-intro-v2 .rw-intro-enter{height:44px;min-height:44px}}
@media(prefers-reduced-motion:reduce){#intro.rw-intro-v2 .rw-intro-step.active .rw-intro-meter::after{animation-duration:2s}#intro.rw-intro-v2 .rw-intro-enter:not(:disabled)::after{animation-duration:4.4s}}
`;
    document.head.append(css);
    intro.querySelectorAll("[data-rw-lang]").forEach(b=>b.addEventListener("click",()=>rwSetLanguage(b.dataset.rwLang)));
    const shell=intro.querySelector(".rw-intro-shell"),hero=intro.querySelector(".rw-intro-hero"),canvas=intro.querySelector("canvas"),ctx=canvas.getContext("2d");
    if(!ctx)return;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let width=1,height=1,heroY=1,heroH=1,raf=0,last=null,t=0;
    const line=(x,y,a,b,color,w=1)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()};
    const ring=(x,y,r,color,w=1)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()};
    function draw(){
        const w=width,h=height,cy=heroY+heroH*.5,cx=w*.5,R=Math.max(8,Math.min(w*.285,heroH*.43)),q=w/390, tau=Math.PI*2;
        ctx.clearRect(0,0,w,h);
        const bg=ctx.createRadialGradient(cx,cy,R*.1,cx,cy,Math.max(h*.8,w));bg.addColorStop(0,"#0a2e43");bg.addColorStop(.38,"#081e30");bg.addColorStop(1,"#071421");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
        // Moving bathymetric contours in two depth layers, kept subordinate to the text.
        for(let i=0;i<2;i++){
            const side=i===0?1:-1,base=i===0?0:w;
            for(let k=0;k<18;k++){
                ctx.beginPath();
                for(let j=0;j<=86;j++){
                    const y=j*h/86,v=y/q;
                    const fold=31*Math.sin(v*.014+i*1.3+t*.43)+23*Math.sin(v*.036+k*.18-t*.57);
                    const neck=33*Math.exp(-Math.pow((y-cy)/(R*1.5),2));
                    const x=base+side*q*(k*6.4+fold+neck+10*Math.cos(v*.057+k*.11+t*.3));
                    if(j)ctx.lineTo(x,y);else ctx.moveTo(x,y);
                }
                ctx.strokeStyle=k%5===0?"#33a1c47a":"#246f9845";ctx.lineWidth=k%5===0?1.05:.65;ctx.stroke();
            }
        }
        // Flow filaments and directional particles pass around the compass.
        const flow=(x,lane)=>cy+(lane-7)*R*.145+R*.28*Math.sin(x/(R*.56)+lane*.23-t*.94)+R*.085*Math.sin(x/(R*.23)-t*1.45+lane*.72);
        for(let k=0;k<15;k++){
            ctx.beginPath();
            for(let j=0;j<=56;j++){let x=j*w/56,y=flow(x,k);j?ctx.lineTo(x,y):ctx.moveTo(x,y)}
            ctx.strokeStyle=k%4===0?"#51cde778":"#2e809b36";ctx.lineWidth=k%4===0?1:.7;ctx.stroke();
        }
        for(let k=0;k<49;k++){
            const x=(k*37*q+t*(37+((k*7)%5)*11)*q)%w,lane=k%15,y=flow(x,lane),slope=(flow(x+2,lane)-flow(x-2,lane))/4;
            const a=Math.atan(slope),len=(5+(k%5)*2)*q;
            ctx.globalAlpha=.35+.45*(.5+.5*Math.sin(t*.8+k*.61));
            line(x-Math.cos(a)*len,y-Math.sin(a)*len,x,y,"#76e6ff",.8);
        }
        ctx.globalAlpha=1;
        const mask=ctx.createRadialGradient(cx,cy,R*.18,cx,cy,R*1.35);mask.addColorStop(0,"#071c2ded");mask.addColorStop(.72,"#0a2032b8");mask.addColorStop(1,"#081a2a00");ctx.fillStyle=mask;ctx.fillRect(cx-R*1.4,cy-R*1.4,R*2.8,R*2.8);
        ring(cx,cy,R*1.08,"#2a6a8075",.8);ring(cx,cy,R,"#5ce6f6c0",1.4);ring(cx,cy,R*.77,"#33758a",.8);ring(cx,cy,R*.47,"#27667c",.8);ring(cx,cy,R*.21,"#4999aa",.7);
        for(let k=0;k<72;k++){const a=k*tau/72,len=k%9===0?.15:k%3===0?.083:.037;
            line(cx+Math.cos(a)*R*(1-len),cy+Math.sin(a)*R*(1-len),cx+Math.cos(a)*R,cy+Math.sin(a)*R,k%9===0?"#b9eef0":"#568fa5",k%9===0?1.2:.7)}
        line(cx-R*.91,cy,cx+R*.91,cy,"#54b6d15b",.8);line(cx,cy-R*.91,cx,cy+R*.91,"#54b6d15b",.8);
        ctx.font="600 "+Math.max(10,13*q)+"px Arial, sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#bbecf2";
        ctx.fillText("N",cx,cy-R-10*q);ctx.fillText("S",cx,cy+R+10*q);ctx.fillText("W",cx-R-13*q,cy);ctx.fillText("E",cx+R+13*q,cy);
        const scan=(t*2.35)%tau-Math.PI/2;
        ctx.save();ctx.beginPath();ctx.arc(cx,cy,R*.98,0,tau);ctx.clip();
        for(let j=0;j<25;j++){ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,R,scan-(j+1)*.046,scan-j*.046);ctx.closePath();ctx.fillStyle="#55d9f4";ctx.globalAlpha=.28*(1-j/25);ctx.fill()}
        ctx.globalAlpha=.68;line(cx,cy,cx+Math.cos(scan)*R,cy+Math.sin(scan)*R,"#73e9fa",1);ctx.restore();
        for(let a=0;a<4;a++){ctx.beginPath();ctx.arc(cx,cy,R*1.07,a*Math.PI/2+.19,a*Math.PI/2+.47);ctx.strokeStyle="#64e0f0b9";ctx.lineWidth=1.7;ctx.stroke()}
        for(let k=0;k<2;k++){const pulse=(t*.66+k*.5)%1;ctx.save();ctx.globalAlpha=(1-pulse)*.63;ring(cx,cy,R*(.17+pulse*.81),"#71e7f6",1.15);ctx.restore();}
        // Radar targets brighten as the scan passes, keeping the boot scene active.
        for(let k=0;k<5;k++){
            const angle=-2.7+k*1.17, radius=R*(.39+(k%3)*.18);
            const dist=(scan-angle+tau*4)%tau;
            const glow=Math.exp(-dist*2.6);
            const x=cx+Math.cos(angle)*radius,y=cy+Math.sin(angle)*radius;
            ctx.save();ctx.globalAlpha=.20+.8*glow;ctx.shadowColor="#73eaff";ctx.shadowBlur=glow*10*q;
            ctx.fillStyle="#b6fbff";ctx.beginPath();ctx.arc(x,y,(1.35+glow*1.35)*q,0,tau);ctx.fill();ctx.restore();
        }
        ctx.save();ctx.globalAlpha=.84;ctx.beginPath();ctx.arc(cx,cy,R*1.12,scan*.55,scan*.55+.68);ctx.strokeStyle="#71e7f6";ctx.lineWidth=2;ctx.stroke();ctx.restore();
        ctx.save();ctx.translate(cx,cy+Math.sin(t*1.5)*q*1.5);ctx.rotate(Math.sin(t*1.10)*.26+Math.sin(t*1.9)*.06);
        ctx.shadowColor="#5be8ff";ctx.shadowBlur=9*q;
        const z=R*.34;ctx.beginPath();ctx.moveTo(z,0);ctx.lineTo(-z*.66,-z*.53);ctx.lineTo(-z*.21,0);ctx.lineTo(-z*.66,z*.53);ctx.closePath();const fill=ctx.createLinearGradient(0,-z,0,z);fill.addColorStop(0,"#d9feff");fill.addColorStop(.52,"#7ae9fa");fill.addColorStop(1,"#1889ac");ctx.fillStyle=fill;ctx.fill();ctx.restore();
    }
    function size(){
        const box=shell.getBoundingClientRect(),radar=hero.getBoundingClientRect();
        if(box.width<1||box.height<1)return;
        width=box.width;height=box.height;heroY=radar.top-box.top;heroH=radar.height;
        const dpr=Math.min(2,devicePixelRatio||1);
        canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw();sync();
    }
    function canAnimate(){
        if(document.hidden||intro.classList.contains("hidden"))return false;
        const r=hero.getBoundingClientRect();return r.width>0&&r.height>0&&(r.bottom??r.height)>0&&(r.top??0)<(window.innerHeight||height);
    }
    function tick(now){raf=0;if(!canAnimate()){last=null;return;}const interval=reduced.matches?50:33;if(last===null){last=now;draw();}else if(now-last>=interval){t+=Math.min(.15,(now-last)/1000)*(reduced.matches?.85:1);last=now;draw()}raf=requestAnimationFrame(tick)}
    function sync(){if(canAnimate()){if(!raf){last=null;raf=requestAnimationFrame(tick)}}else if(raf){cancelAnimationFrame(raf);raf=0;last=null}}
    rwIntroAnimation={size,sync};
    if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(size);observer.observe(shell);observer.observe(hero)}
    if(typeof IntersectionObserver!=="undefined")new IntersectionObserver(sync).observe(hero);
    window.addEventListener("resize",size,{passive:true});window.addEventListener("scroll",sync,{passive:true,capture:true});window.addEventListener("pageshow",sync);document.addEventListener("visibilitychange",sync);reduced.addEventListener?.("change",sync);
    size();
}
