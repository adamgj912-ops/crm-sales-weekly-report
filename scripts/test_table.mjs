import assert from 'node:assert/strict';
import {extractTable,validatePages} from './table.mjs';
function fixture(headers,rows) {
 globalThis.document={querySelectorAll(selector){return selector==='head'?[{querySelectorAll:()=>headers.map(textContent=>({textContent}))}]:[{querySelectorAll:()=>rows.map(row=>({children:row.map(textContent=>({tagName:'TD',textContent}))}))}];}};
}
const cfg={headerSelector:'head',bodySelector:'body',fields:{customer:'Customer',owner:'Owner'}};
fixture(['Customer','Owner'],[['A','B']]);assert.deepEqual(extractTable(cfg),[{customer:'A',owner:'B'}]);
fixture(['Owner','Customer'],[['B','A']]);assert.deepEqual(extractTable(cfg),[{customer:'A',owner:'B'}]);
fixture(['Customer'],[['A']]);assert.throws(()=>extractTable(cfg),/HEADER_CHANGED/);
fixture(['Customer','Customer','Owner'],[['A','A','B']]);assert.throws(()=>extractTable(cfg),/HEADER_CHANGED/);
fixture(['Customer','Owner'],[['A']]);assert.throws(()=>extractTable(cfg),/ROW_SHAPE/);
assert.deepEqual(validatePages([{number:1,rows:[{a:1}],last:true}],1),{pages:1,rows:1});
assert.throws(()=>validatePages([{number:1,rows:[1]},{number:2,rows:[1],last:true}],2),/REPEATED/);
assert.throws(()=>validatePages([{number:1,rows:[],last:true}],3),/EMPTY/);
assert.deepEqual(validatePages([{number:1,rows:[],last:true}],0),{pages:1,rows:0});
console.log('9 extraction/pagination cases passed');
