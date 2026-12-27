'use strict';
const assert = require('assert');
const fs = require('fs');
const source = fs.readFileSync(require.resolve('../js/renderer'), 'utf8');
assert(source.includes("this.text('V2.8.1'"), 'header should show current patch version');
assert(source.includes("this.button('签到 / 周任务',230,345,125,29"), 'retention entry remains available');
assert(!source.includes('this.text(p.daily.date,355,365'), 'daily date must not occupy the retention button hit/text area');
console.log('Progression header overlap PASS: current version label and non-overlapping retention entry.');
