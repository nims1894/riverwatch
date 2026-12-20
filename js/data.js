
const riverwatch = {

    /* ========================================================================
     * [CONST] Doctrine
     * ======================================================================*/
    const: {
        version: "0.4.0-cab022",
        mission: "Stay the Course",
        subtitle: "Personal Navigation System for Reaching the Open Sea.",
        operator: "NIMS",
        principles: [
            "Observe the River.",
            "Adapt the Boat.",
            "Continue the Voyage."
        ],
        developmentDoctrine: [
            "Automate what changes often.",
            "Manualize what changes rarely.",
            "Never increase complexity for insignificant gains."
        ]
    },

    /* ========================================================================
     * [POLICY] 사용자 수정 가능 판단 기준
     * ======================================================================*/
    policy: {
        marketDataHub: {enabled:true,provider:"Authenticated API", marketCsvUrl:"marketCsvUrl", portfolioCsvUrl:"portfolioCsvUrl", manualConfigCsvUrl:"manualConfigCsvUrl", riverCalibrationCsvUrl:"riverCalibrationCsvUrl", portfolioConfigCsvUrl:"portfolioConfigCsvUrl", controlRulesCsvUrl:"controlRulesCsvUrl", openSeaLogbookCsvUrl:"openSeaLogbookCsvUrl", marketPeakCsvUrl:"marketPeakCsvUrl", voyagePlanCsvUrl:"voyagePlanCsvUrl" , timeoutMs:45000},

        // STEP 1C · Captain Order history writer.
        // Paste the deployed RiverWatch Apps Script Web App URL here after deployment.
        // Empty URL keeps RiverWatch read-only and stores the last observed order locally.
        doctrineAudit: {
            enabled: false,
            webAppUrl: "",
            baselineDate: "2026-08-14",
            sellToleranceKRW: 500000
        },

        fuelSupply: {
            baselineDate: "2026-08-14",
            firstEvaluationMonth: "2026-09"
        },

        riverMetricWeights: {
            fedRate: 25,
            vix: 20,
            m2: 15,
            oil: 10,
            usdkrw: 10,
            aiCapex: 10,
            nvdaDcRevenue: 10
        },

        riverHealthMinimumValidWeight: 70,
        manualSensorStaleDays: 120,

        riverHealthScoring: {
            // Numeric metric rules are the SSoT for both River Health and Environment.
            // score is linearly interpolated between finite anchors to avoid step changes.
            usdkrw: [
                { max: 1350, score: 95, growth: 2, defensive: -1, label: "Risk-on friendly" },
                { max: 1450, score: 88, growth: 1, defensive: 0, label: "Normal" },
                { max: 1525, score: 78, growth: 0, defensive: 1, label: "Caution" },
                { max: 1600, score: 62, growth: -1, defensive: 2, label: "Defensive favored" },
                { max: 1700, score: 40, growth: -3, defensive: 3, label: "FX stress" },
                { max: Infinity, score: 40, growth: -3, defensive: 3, label: "FX stress" }
            ],
            vix: [
                { max: 15, score: 95, growth: 2, defensive: -1, label: "Calm" },
                { max: 20, score: 85, growth: 1, defensive: 0, label: "Stable" },
                { max: 25, score: 75, growth: 0, defensive: 0, label: "Neutral" },
                { max: 35, score: 62, growth: -2, defensive: 2, label: "Fear rising" },
                { max: 50, score: 40, growth: -3, defensive: 3, label: "Stress" },
                { max: Infinity, score: 40, growth: -3, defensive: 3, label: "Stress" }
            ],
            oilPressure: [
                { max: 50, score: 90, growth: 1, defensive: 0, label: "Low energy pressure" },
                { max: 65, score: 95, growth: 2, defensive: -1, label: "Favorable energy" },
                { max: 85, score: 95, growth: 2, defensive: -1, label: "Normal growth zone" },
                { max: 100, score: 75, growth: -1, defensive: 1, label: "Inflation pressure" },
                { max: 120, score: 50, growth: -2, defensive: 2, label: "Energy shock" },
                { max: 140, score: 20, growth: -3, defensive: 3, label: "Severe oil stress" },
                { max: Infinity, score: 20, growth: -3, defensive: 3, label: "Severe oil stress" }
            ],
            fedRateState: {
                cutting: { score: 95, growth: 3, defensive: -2, label: "Cutting cycle" },
                cutExpected: { score: 88, growth: 2, defensive: -1, label: "Cut expected" },
                pause: { score: 80, growth: 0, defensive: 0, label: "Pause" },
                hikingEnded: { score: 70, growth: -1, defensive: 1, label: "Hiking ended" },
                hiking: { score: 45, growth: -3, defensive: 2, label: "Hiking cycle" }
            },
            aiCapexTrend: {
                strongIncreasing: { score: 100, growth: 3, defensive: -1, label: "Strong increasing" },
                increasing: { score: 90, growth: 2, defensive: -1, label: "Increasing" },
                stable: { score: 80, growth: 0, defensive: 0, label: "Stable" },
                decreasing: { score: 60, growth: -2, defensive: 1, label: "Decreasing" },
                strongDecreasing: { score: 40, growth: -3, defensive: 2, label: "Strong decreasing" }
            },
            nvdaDcRevenueGrowth: [
                { min: 40, score: 95, growth: 3, defensive: -1, label: "Very strong" },
                { min: 20, score: 86, growth: 1, defensive: 0, label: "Strong" },
                { min: 0, score: 70, growth: 0, defensive: 0, label: "Positive" },
                { min: -Infinity, score: 45, growth: -2, defensive: 1, label: "Weak" }
            ],
            m2Trend: {
                strongIncreasing: { score: 100, growth: 3, defensive: -1, label: "Strong increasing" },
                increasing: { score: 90, growth: 2, defensive: -1, label: "Increasing" },
                stable: { score: 80, growth: 0, defensive: 0, label: "Stable" },
                decreasing: { score: 60, growth: -2, defensive: 1, label: "Decreasing" },
                strongDecreasing: { score: 40, growth: -3, defensive: 2, label: "Strong decreasing" }
            }
        },

        boatHealthWeights: {
            trimBalance: 30,
            riverFit: 20,
            enginePower: 30,
            fuelSupply: 20
        },

        structuralIntegrityWeights: {
            diversification: 40,
            reserve: 35,
            speculation: 25
        },

        boatArchetypeThresholds: {
            aggressiveGrowth: 60,
            balancedGrowth: 45,
            coreIndex: 35
        },

        voyageCagrAdjustment: {
            river: [
                { min: 90, adjustment: 0.010 },
                { min: 80, adjustment: 0.000 },
                { min: 70, adjustment: -0.005 },
                { min: 60, adjustment: -0.010 },
                { min: -Infinity, adjustment: -0.020 }
            ],
            boat: [
                { min: 95, adjustment: 0.005 },
                { min: 90, adjustment: 0.0025 },
                { min: 80, adjustment: 0.000 },
                { min: 70, adjustment: -0.005 },
                { min: -Infinity, adjustment: -0.010 }
            ]
        },

        actionThresholds: {
            stayCourse: 90,
            keepWatch: 80,
            adaptBoat: 70,
            recoverCourse: 80
        },

        // Deprecated compatibility table. Runtime Environment calculation uses
        // riverHealthScoring above as its single source of truth.
        riverMatrix: {
            usdkrw: [
                { max: 1350, growth: 2, defensive: -1, label: "Risk-on friendly" },
                { max: 1450, growth: 1, defensive: 0, label: "Normal" },
                { max: 1525, growth: 0, defensive: 1, label: "Caution" },
                { max: 1600, growth: -1, defensive: 2, label: "Defensive favored" },
                { max: Infinity, growth: -3, defensive: 3, label: "FX stress" }
            ],
            vix: [
                { max: 15, growth: 2, defensive: -1, label: "Calm" },
                { max: 20, growth: 1, defensive: 0, label: "Stable" },
                { max: 25, growth: 0, defensive: 0, label: "Neutral" },
                { max: 35, growth: -2, defensive: 2, label: "Fear rising" },
                { max: Infinity, growth: -3, defensive: 3, label: "Stress" }
            ],
            oilPressure: [
                { max: 50, growth: -2, defensive: 2, label: "Recession risk" },
                { max: 65, growth: -1, defensive: 1, label: "Demand softening" },
                { max: 85, growth: 2, defensive: -1, label: "Normal growth zone" },
                { max: 100, growth: -1, defensive: 1, label: "Inflation pressure" },
                { max: 120, growth: -2, defensive: 2, label: "Energy shock" },
                { max: Infinity, growth: -3, defensive: 3, label: "Severe oil stress" }
            ]
        }
    },

    manual: {boatConfiguration:{}}, portfolioConfiguration:[], controlRules:{}, manualConfig:{}, portfolio:[], openSeaLogbook:[], auto:{dataSource:"OFFLINE",syncStatus:{},syncErrors:{},marketPrices:{}}, calc:{logbook:[],allocationHoldings:[],riverMetricScores:{}}
};
