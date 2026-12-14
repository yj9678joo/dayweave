// PostgreSQL clients use PGHOST/PGUSER/PGPASSWORD/PGDATABASE from the process environment.
const {spawnSync}=require('node:child_process');
const {randomBytes,createCipheriv,createDecipheriv,scryptSync}=require('node:crypto');
const fs=require('node:fs');
const [mode,file]=process.argv.slice(2);
const secret=process.env.DAYWEAVE_BACKUP_PASSWORD;
if(!secret || secret.length<16 || !file || !['backup','restore'].includes(mode)) throw Error('backup|restore <file> and DAYWEAVE_BACKUP_PASSWORD (16+ characters) required');
function pg(command,args,input){
 const container=process.env.DAYWEAVE_DB_CONTAINER;
 const result=container?spawnSync('docker',['exec','-i',container,command,'-U','postgres',...args],{input,maxBuffer:1024**3}):spawnSync(command,args,{input,maxBuffer:1024**3});
 if(result.error||result.status!==0)throw Error(command+' failed: '+(result.stderr??result.error).toString().slice(0,500));
 return result.stdout;
}
if(mode==='backup'){
 const data=pg('pg_dump',['-Fc','--schema=public','--schema=auth','-d',process.env.PGDATABASE||'postgres']);
 const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(secret,salt,32),cipher=createCipheriv('aes-256-gcm',key,iv);
 const enc=Buffer.concat([cipher.update(data),cipher.final()]);
 fs.writeFileSync(file,Buffer.concat([Buffer.from('DW01'),salt,iv,cipher.getAuthTag(),enc]),{flag:'wx',mode:0o600});
 console.log('Encrypted backup created.');
}else{
 const db=process.env.PGDATABASE;
 if(!db || !/^dayweave_restore_[a-z0-9_]+$/.test(db))throw Error('Use a fresh database named dayweave_restore_*');
 const data=fs.readFileSync(file);
 if(data.subarray(0,4).toString()!=='DW01')throw Error('Invalid backup');
 const cipher=createDecipheriv('aes-256-gcm',scryptSync(secret,data.subarray(4,20),32),data.subarray(20,32));
 cipher.setAuthTag(data.subarray(32,48));
 const plain=Buffer.concat([cipher.update(data.subarray(48)),cipher.final()]);
 pg('createdb',['-T','template0',db]);
 pg('pg_restore',['--single-transaction','--exit-on-error','-d',db],plain);
 console.log('Restored to '+db);
}
