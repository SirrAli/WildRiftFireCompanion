const RUSH_COMPONENT_HINTS = {
  'Mortal Reminder':        "Rush Executioner's (800g)",
  'Chempunk Chainsword':    "Rush Executioner's (800g)",
  'Morellonomicon':         'Rush Oblivion Orb (800g)',
  'Thornmail':              'Rush Bramble Vest (800g)',
  'Mercurial Scimitar':     'Rush QSS (1100g)',
  'Maw of Malmortius':      'Rush Hexdrinker (1100g)',
  "Randuin's Omen":         "Rush Warden's Mail (1050g)",
  'Frozen Heart':           "Rush Warden's Mail (1050g)",
  "Zhonya's Hourglass":     "Rush Seeker's Armguard",
  "Banshee's Veil":         'Rush Verdant Barrier',
  "Serpent's Fang":         "Finish full Serpent's Fang for Shield-Break (Dirk alone won't cut shields)",
  'Guardian Angel':         'Buy Chain Vest early vs AD'
};

function getRushHint(itemName) {
  return RUSH_COMPONENT_HINTS[itemName] || '';
}
