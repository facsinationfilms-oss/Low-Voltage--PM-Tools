const fs=require('fs'), assert=require('assert');
const D=(process.env.APP_DIR||'.')+'/';
const R=require(D+'switch-read.js'), M=require(D+'switch-match.js');
let n=0; const t=(name,fn)=>{try{fn();n++}catch(e){console.log('FAIL',name,e.message);process.exitCode=1}};
const enc=s=>new TextEncoder().encode(s);
const one=async(name,csv)=>{const o=await R.readFiles([{name,bytes:enc(csv)}]);return M.prepare(o.tables[0])};
const run=async(name,csv,type)=>{const tb=await one(name,csv);const p=M.plan(tb,type);return {tb,p,b:M.build(tb,p)}};
(async()=>{
t('money',()=>{for(const [s,v] of [['$1,234.56',123456],['(12.00)',-1200],['-$5',-500],['$-5',-500],['0',0],['.5',50],['1.234,56',null],['12,34',null],['TBD',null],['',null],['1e3',null],['$',null]]) assert.strictEqual(M.money(s),v,s)});
t('date',()=>{for(const [s,o,v] of [['3/14/2026','mdy','2026-03-14'],['14/3/2026','dmy','2026-03-14'],['2026-03-14T10:00:00Z','mdy','2026-03-14'],['Mar 14, 2026','mdy','2026-03-14'],['Monday, March 14th, 2026','mdy','2026-03-14'],['14-Mar-26','mdy','2026-03-14'],['02/30/2026','mdy',null],['13/45/2026','mdy',null],['46100','mdy','2026-03-19'],['soon','mdy',null]]) assert.strictEqual(M.date(s,o),v,s)});
t('order',()=>{assert.strictEqual(M.dateOrder(['1/2/2026','25/2/2026']).order,'dmy');assert(M.dateOrder(['1/2/2026']).problem);assert(M.dateOrder(['13/1/2026','1/13/2026']).problem.includes('mixes'))});
// sample company from the page itself
const src=fs.readFileSync(D+'switch.js','utf8'); const body=src.slice(src.indexOf('  function sampleFiles'),src.indexOf('  /* ---------- events'));
const files=new Function(body+';return sampleFiles()')();
const out=await R.readFiles(files); const sets={};
for(const raw of out.tables){const tb=M.prepare(raw),p=M.plan(tb);const b=M.build(tb,p);b.file=raw.file;sets[p.type]={tb,p,b};
  console.log(raw.file,'->',p.type,p.typeSure?'':'(check)',tb.columns.map(c=>tb.headings[c]+'='+(p.map[c]?p.map[c].field+(p.map[c].sure?'':'?'):'-')).join(', '))}
t('types',()=>assert.deepStrictEqual(Object.keys(sets).sort(),['customers','invoices','items','jobs','payments']));
t('invoice lines',()=>{const b=sets.invoices.b;assert.strictEqual(b.records.length,2);assert.strictEqual(b.records[0].lines.length,2);assert.strictEqual(b.money.cents,648000+712500)});
t('jobs',()=>{const b=sets.jobs.b;assert.strictEqual(b.money.cents,648000+1425000+89000);assert.strictEqual(b.money.missing,1);assert.strictEqual(b.problems.length,2);assert.strictEqual(b.records[3].extra['Total'],'TBD');assert.strictEqual(b.records[0].v.status,'done');assert(b.notes.some(x=>x.includes('Waiting on parts'))===false)});
t('payments',()=>assert.strictEqual(sets.payments.b.money.cents,648000+500000+25000));
t('extra kept',()=>assert.strictEqual(sets.customers.b.records[0].extra['Gate Code'],'4411#'));
const x=M.crossCheck(Object.values(sets).map(s=>s.b));
t('cross',()=>{assert.strictEqual(x.duplicates.length,1);assert(x.orphans.some(o=>o.name==='Cedar Plaza'));assert(x.orphans.some(o=>o.name==='Invoice INV-1987'))});
// excel + zip
const z=await R.readFiles([{name:'all.zip',bytes:new Uint8Array(fs.readFileSync('all.zip'))}]);
console.log(z.tables.map(q=>q.file+'|'+q.sheet), z.others.map(o=>o.name), z.failed);
t('zip',()=>{assert.strictEqual(z.tables.length,4);assert.strictEqual(z.others.length,1);assert.strictEqual(z.failed.length,0)});
const est=M.prepare(z.tables.find(q=>q.sheet==='Estimates')); const ep=M.plan(est),eb=M.build(est,ep);
t('xlsx',()=>{assert.strictEqual(ep.type,'quotes');assert.strictEqual(eb.records.length,2);assert.strictEqual(eb.records[0].v.date,'2026-03-02');assert.strictEqual(eb.records[1].v.date,'2026-11-30');assert.strictEqual(eb.money.cents,123456+30);assert.strictEqual(eb.records[1].v.customer,'Ünïcode & <Sons>');assert.strictEqual(eb.records[0].extra.Zip,'02134')});
t('semicolon',()=>{const c=M.prepare(z.tables.find(q=>q.file.endsWith('clients.csv')));assert.strictEqual(c.rows[0][0],'Smith; Jones');assert.strictEqual(M.plan(c).type,'customers')});
// bad input
const bad=await R.readFiles([{name:'a.xlsx',bytes:enc('nope')},{name:'b.xls',bytes:enc('x')},{name:'c.csv',bytes:enc('')},{name:'d.csv',bytes:enc('a,b\n"open,1\n')},{name:'e.zip',bytes:enc('PK junk')},{name:'f.pdf',bytes:enc('%PDF')}]);
t('bad',()=>{assert.strictEqual(bad.failed.length,5);assert.strictEqual(bad.others.length,1);assert.strictEqual(bad.tables.length,0)});
const s=await run('c.csv','Name,Email,Card Number,SSN,Notes,Acct\nA,a@b.co,4111111111111111,123-45-6789,"card 4111 1111 1111 1111 ssn 123-45-6789",4012888888881881\n','customers');
t('secrets',()=>{const all=JSON.stringify([s.tb,s.b]);assert(!/4111|123-45-6789|40128888/.test(all),all);assert.strictEqual(s.tb.removed.length,4)});
t('csv guard',()=>assert.strictEqual(M.toCsv([['=1+1','-$5.00','@x','a,b']]),"'=1+1,-$5.00,'@x,\"a,b\""));
const d=await run('inv.csv','Invoice Number,Customer,Total\n5,A,10\n5,B,20\n','invoices');
t('same number clash',()=>{assert.strictEqual(d.b.records.length,2);assert.strictEqual(d.b.problems.length,1);assert.strictEqual(d.b.money.cents,3000)});
const li=await run('i.csv','Invoice Number,Item,Line Total\n7,a,1.10\n7,b,2.20\n','invoices');
t('total from lines',()=>assert.strictEqual(li.b.money.cents,330));
const unk=await run('mystery.csv','Alpha,Beta\n1,2\n');
t('unknown',()=>assert.strictEqual(unk.p.type,'other'));
// one column per field
const mv=await run('customers.csv','Name,Email,Other\nA,a@b.co,z@b.co\n');
t('setField',()=>{M.setField(mv.p.map,'2','email');assert.strictEqual(mv.p.map[1],undefined);assert.strictEqual(mv.p.map[2].field,'email')});
// remembered choice
const again=M.plan(mv.tb,null,{type:'customers',fields:{name:'name',email:'',other:'email'}});
t('memory',()=>{assert.strictEqual(again.map[2].field,'email');assert(!again.map[1])});
// big
let big='Customer ID,Display Name,Email,Phone\n';for(let i=0;i<50000;i++)big+=`${i},Person ${i},p${i}@x.co,555-000-0000\n`;
const t0=Date.now();const g=await run('customers.csv',big);M.crossCheck([g.b]);console.log('50k rows ms',Date.now()-t0);
t('big',()=>assert.strictEqual(g.b.records.length,50000));
console.log('passed',n);
})();
(()=>{const assert=require('assert');
const tb=M.prepare({file:'a.csv',rows:[['Name','Serial','Note'],['A','356938035643809','pay 4111-1111-1111-1111']]});
assert.strictEqual(tb.rows[0][1],'356938035643809');assert(tb.rows[0][2].includes('removed'));assert(tb.removed[0].includes('(1)'));console.log('imei ok')})();
