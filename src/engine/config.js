// Every number Team 3's engine assumes, in one place. Change them here, not in the code.

export const CONFIG = {
  // cascade (DIIM)
  HORIZON_MIN: 360, // how far ahead the forecast looks
  FORECAST_STEP_MIN: 2, // step of the forecast (the live state itself moves in 1-minute steps)
  CASCADE_HOPS: 2, // an incident's effects are followed this many dependency steps downstream
  DOWN_AT: 0.5, // inoperability at which an asset counts as down
  DEGRADED_AT: 0.1, // ... and as degraded
  LOSS_AT: 0.2, // share of a supply a consumer must lose before it counts as cut off
  RESPONSE_MIN: 5, // how fast an asset follows the loss of what it depends on (time constant)
  RECOVERY_MIN: 20, // how fast it comes back once the cause is gone
  REFILL_RATE: 0.5, // a reserve refills at this share of its hourly use once supply is back

  // risk R = 100 x confidence x (wD x D + wK x min(K, 1) + wU x U), then the floors
  RISK: { wD: 0.5, wK: 0.3, wU: 0.2, FLOOR_LIFE: 80, FLOOR_DIRECTIVE: 60 },

  // attack or fault, when Team 2 sends a probability without a label
  ATTACK_AT: 0.65,
  FAULT_AT: 0.35,

  // Base rate of "this anomaly is a cyberattack". A score record may name a level ("prior": "elevated")
  // instead of a number. Elevated = INCD has raised the threat level (wartime campaigns).
  PRIOR: { normal: 0.05, elevated: 0.15 },

  // The evidence catalog (E1-E11) from the research doc "Attack Scenarios & Scoring Model".
  // lr = likelihood ratio P(evidence | attack) / P(evidence | fault); the engine adds ln(lr) to the
  // log-odds. Expert-assigned starting values (as in Chockalingam et al., TU Delft), to be
  // re-calibrated after every drill. Each item is its own group, so it is counted once.
  EVIDENCE: {
    E1: { lr: 8, text: 'Remote or unknown login, or config change, on the device in the 30 min before' },
    E2: { lr: 6, text: 'Command executed with no matching operator action in the HMI log' },
    E3: { lr: 6, text: 'No matching official upstream trigger (e.g. siren with no Home Front Command alert)' },
    E4: { lr: 4, text: 'Same vendor or model affected in unrelated areas of the city' },
    E5: { lr: 3, text: 'Active INCD advisory or campaign against this system type' },
    E6: { lr: 3, text: 'Readings that break physics' },
    E7: { lr: 3, text: 'Device stays online but reports false or abnormal data' },
    E8: { lr: 0.5, text: 'Device silent, no heartbeat' },
    E9: { lr: 0.2, text: 'Failures clustered on one street or one power feeder' },
    E10: { lr: 0.3, text: 'Power company reports an outage in the same sector' },
    E11: { lr: 0.05, text: 'Independent physical confirmation of a physical cause (crew or citizen photo)' },
  },

  // ODNI ICD 203 words for a probability: [upper bound, words]
  ICD203: [
    [0.05, 'almost no chance'],
    [0.2, 'very unlikely'],
    [0.45, 'unlikely'],
    [0.55, 'roughly even chance'],
    [0.8, 'likely'],
    [0.95, 'very likely'],
    [1.01, 'almost certain'],
  ],

  // CISA NCISS-style severity, shown beside R. Factor levels are quoted from the CISA Federal Incident
  // Notification Guidelines; CISA does not publish its weights, so the weights and score bands are ours.
  NCISS: {
    FACTORS: [
      { key: 'functional', name: 'Functional impact', weight: 0.3, levels: ['No impact', 'No impact to services', 'Minimal impact, non-critical services', 'Minimal impact, critical services', 'Significant impact, non-critical services', 'Denial of non-critical services', 'Significant impact, critical services', 'Denial of critical services / loss of control'] },
      { key: 'location', name: 'Location / asset tier', weight: 0.15, levels: ['Unknown', 'Business DMZ', 'Business network', 'Business network management', 'Critical system DMZ', 'Critical system management (HMI)', 'Critical systems (PLC, field)', 'Safety systems'] },
      { key: 'information', name: 'Information impact', weight: 0.1, levels: ['No impact', 'Suspected but not identified', 'Privacy data breach', 'Proprietary information breach', 'Destruction of non-critical systems', 'Critical systems data breach', 'Core credential compromise', 'Destruction of critical system'] },
      { key: 'recoverability', name: 'Recoverability', weight: 0.15, levels: ['Regular', 'Supplemented', 'Extended', 'Not recoverable'] },
      { key: 'cross_sector', name: 'Cross-sector dependency', weight: 0.15, levels: ['No other service depends on it', '1 other service', '2 other services', '3 or more other services'] },
      { key: 'people', name: 'Potential impact (people)', weight: 0.15, levels: ['Under 100', '100 to 1,000', '1,000 to 10,000', '10,000 to 100,000', 'Over 100,000'] },
    ],
    // CISA Cyber Incident Severity Schema names and colours; the cut-offs are ours
    BANDS: [
      { min: 90, level: 'Emergency', color: 'black' },
      { min: 75, level: 'Severe', color: 'red' },
      { min: 55, level: 'High', color: 'orange' },
      { min: 35, level: 'Medium', color: 'yellow' },
      { min: 15, level: 'Low', color: 'green' },
      { min: 0, level: 'Baseline', color: 'blue' },
    ],
    LIFE_SAFETY_MIN: 'Severe', // direct threat to public health or life: at least this level
  },

  // tasks
  REPAIR_SKILL: { water: 'water_repair', it: 'it_recovery', comms: 'it_recovery', traffic: 'traffic_tech', lighting: 'electrician', power: 'electrician' },
  CYBER_SKILL: 'cyber_response', // repair of a computer-controlled asset that was attacked
  PROTECT_SKILL: { water: 'water_tanker', power: 'generator', comms: 'mobile_cell' },
  WORK_MIN: { water_repair: 40, cyber_response: 120, it_recovery: 90, traffic_tech: 30, electrician: 30, water_tanker: 20, generator: 25, mobile_cell: 30, public_alert: 10, liaison: 10 },
  ALERT_POPULATION: 20000, // alert the public when people served x how badly the asset is hit reaches this

  // dispatch
  DISPATCH_EVERY_MIN: 10,
  MOBILIZE_MIN: 3,
  ROAD_FACTOR: 1.3, // road distance compared with a straight line
  DEFAULT_SPEED_KMH: 30,
  ESCALATE_WAIT_MIN: 45, // a task that cannot start within this time is flagged for escalation
}

export const SKILL_LABEL = {
  water_repair: 'water repair',
  cyber_response: 'cyber response',
  it_recovery: 'IT recovery',
  traffic_tech: 'traffic signals',
  electrician: 'electrician',
  water_tanker: 'water tanker',
  generator: 'generator',
  mobile_cell: 'mobile cell site',
  public_alert: 'public alert',
  liaison: 'liaison with the owner',
}
