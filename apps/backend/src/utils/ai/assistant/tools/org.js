'use strict';

const { zoneParts } = require('./common');

module.exports = [
  {
    key: 'org.today',
    app: null,
    allowed: () => true,
    description: 'Current date, time and weekday in the organization time zone. Call it first for any question that names a period such as "last month" or "this week".',
    input: { type: 'object', properties: {}, additionalProperties: false },
    async run(tc) {
      const now = new Date();
      const p = zoneParts(now, tc.timeZone);
      const pad = (n) => String(n).padStart(2, '0');
      return { now: now.toISOString(), timeZone: tc.timeZone, localDate: `${p.year}-${pad(p.month)}-${pad(p.day)}`, localTime: `${pad(p.hour)}:${pad(p.minute)}`, weekday: p.weekday };
    },
  },
];
