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
