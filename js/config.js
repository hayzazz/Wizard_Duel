// Balance and tuning. Distances are in world units (the arena is 19 across), times in seconds.
// Change anything here and reload; in multiplayer the host's numbers are the ones used.

export const ARENA_R = 9.5;
export const WIZARD_R = 0.6;
export const MAX_HP = 100;
export const BODY_GAP = 1.3;          // wizards cannot get closer than this (centre to centre)
export const MOVE_SPEED = 4.6;
export const TURN_RATE = 11;          // radians per second
export const BEAM_TURN_RATE = 5.5;    // slower while firing the energy beam

export const ORB = {
  fireEvery: 1.6, fireDamage: 1.5, fireSpeed: 10,   // each fire orb shoots this often
  iceEvery: 2.0, iceHeal: 1.0,                    // each ice orb heals this often
  lightSpeed: 0.12,                               // +12% movement speed per lightning orb
};

export const PICKUP = { heal: 10, minGap: 7, maxGap: 12, max: 2, life: 16 };

// windup = delay before the spell happens, anim = length of the casting animation
export const SPELLS = {
  fireball: { name: 'Fireball', combo: 'FFF', cd: 10, windup: 0.36, anim: 0.65,
    damage: 27, speed: 13, radius: 0.8, blast: 2.3 },
  meteor: { name: 'Meteor', combo: 'FFI', cd: 10, windup: 0.5, anim: 0.75,
    delay: 1.0, radius: 2.1, damage: 27 },
  beam: { name: 'Energy Beam', combo: 'FFL', cd: 10, windup: 0.35, anim: 0.35,
    duration: 3, dps: 9, width: 0.4, push: 1.2 },
  armor: { name: 'Ice Armor', combo: 'III', cd: 20, windup: 0.5, anim: 0.75,
    duration: 10, hps: 2 },
  steam: { name: 'Steam Blast', combo: 'IIF', cd: 10, windup: 0.25, anim: 0.25,
    duration: 3, range: 6.5, halfAngle: 22 * Math.PI / 180, dps: 4.5, slow: 0.5, linger: 2, push: 0.8 },
  blizzard: { name: 'Blizzard', combo: 'IIL', cd: 10, windup: 0.45, anim: 0.9,
    duration: 10, radius: ARENA_R * Math.sqrt(0.2), dps: 1.8, slow: 0.5 },
  zipzap: { name: 'Zip Zap', combo: 'LLL', cd: 3, windup: 0, anim: 0.35,
    distance: ARENA_R, damage: 12, width: 0.55, stun: 0.5 },
  thunderclap: { name: 'Thunderclap', combo: 'LLF', cd: 10, windup: 0.45, anim: 0.68,
    directDamage: 42, directRadius: 1.8, damage: 15, radius: 3.8 },
  icicles: { name: 'Electric Icicles', combo: 'LLI', cd: 5, windup: 0.26, anim: 0.52,
    damage: 10.5, speed: 13, radius: 0.35, stun: 0.5 },
  deafen: { name: 'Deafening Blast', combo: 'FIL', cd: 10, windup: 0.4, anim: 0.7,
    damage: 18, range: 7.5, speed: 18, halfAngle: Math.PI / 4, silence: 3 },
};

export const SPELL_IDS = Object.keys(SPELLS);

// Optional relay servers for difficult networks. Leave as null to use PeerJS's defaults.
// Example: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'turn:HOST:443', username: 'U', credential: 'P' }]
export const ICE_SERVERS = null;
