'use strict';
const fs=require('node:fs'),path=require('node:path');
function readMonthlyFile(dir,name){
 if(!['monthly-budgets.json','monthly-revenue.json'].includes(name))throw Error('Unsupported monthly source');
 const file=path.join(dir,name);if(!fs.existsSync(file))return {schemaVersion:1,months:{}};
 if(fs.lstatSync(file).isSymbolicLink()||fs.statSync(file).size>4*1024*1024)throw Error('Invalid monthly source');
 const value=JSON.parse(fs.readFileSync(file,'utf8'));
 if(value.schemaVersion!==1||!value.months||typeof value.months!=='object')throw Error('Invalid monthly schema');
 return value;
}
module.exports={readMonthlyFile};
