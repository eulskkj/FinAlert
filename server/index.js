import { installSchedule, installNotificationApi, notifyAfterSave } from './notifications.js';
import { saveState } from './repository.js';
import express from 'express';
import mysql from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { emailValid,passwordValid,hashPassword,verifyPassword,newToken,hashToken,sessionToken,originAllowed } from './security.js';
import { validateBackup,makeBackup } from '../src/core/backup.js';
import { emptyData } from '../src/core/cloud.js';
// TiDB Cloud: nenhuma dependência de um MySQL local.
const hosted = process.env.RENDER === 'true';
const origin = process.env.RENDER_EXTERNAL_URL || process.env.APP_ORIGIN || 'http://localhost:5173';
if (hosted && !origin.startsWith('https:')) {
    throw new Error('Configure uma origem HTTPS para o FinAlert no Render.');
}
for (const name of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!process.env[name]) throw new Error('Variável de ambiente obrigatória ausente: ' + name);
}
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectionLimit: 5,
    timezone: 'Z',
    ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true, verifyIdentity: true }
});
const app=express(); app.disable('x-powered-by');
if (hosted) app.set('trust proxy', 1);
app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});if(!['GET','HEAD'].includes(req.method)&&!(req.method==='POST'&&req.path==='/internal/notifications/run')&&!originAllowed(req.get('origin'),origin))return res.status(403).json({message:'Origem não autorizada.'});next();});
app.use(express.json({limit:'2mb'}));
app.get('/health', (_req,res)=>res.json({ok:true}));
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
installSchedule(app,pool);
const cookieOpts={httpOnly:true,sameSite:'strict',secure:origin.startsWith('https:'),path:'/api',maxAge:7*86400000};
const attempts=new Map();
function throttle(req,res,next){const now=Date.now();for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);const key=req.ip;const v=attempts.get(key)||{count:0,until:now+600000};if(++v.count>12)return res.status(429).json({message:'Muitas tentativas. Aguarde 10 minutos.'});attempts.set(key,v);next();}
async function issue(req,res,user){const old=sessionToken(req.headers.cookie);if(old)await pool.execute('DELETE FROM sessions WHERE token_hash=?',[hashToken(old)]);await pool.execute('DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()');const token=newToken();await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))',[hashToken(token),user.id]);res.cookie('finalert_session',token,cookieOpts).json({user:{id:user.id,email:user.email}});}
const dummy=await hashPassword(newToken());
app.post('/api/signup',throttle,wrap(async(req,res)=>{const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'';const password=req.body?.password;if(!emailValid(email)||!passwordValid(password))return res.status(400).json({message:'Informe e-mail válido e senha de 10 a 128 bytes.'});const user={id:randomUUID(),email};try{await pool.execute('INSERT INTO users(id,email,password_hash) VALUES(?,?,?)',[user.id,email,await hashPassword(password)]);}catch(e){if(e.code==='ER_DUP_ENTRY')return res.status(409).json({message:'Não foi possível criar a conta com este e-mail.'});throw e;}await issue(req,res,user);}));
app.post('/api/login',throttle,wrap(async(req,res)=>{const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'';const p=req.body?.password;if(!emailValid(email)||typeof p!=='string'||Buffer.byteLength(p)>128)return res.status(400).json({message:'Credenciais inválidas.'});const [rows]=await pool.execute('SELECT id,email,password_hash FROM users WHERE email=?',[email]);const user=rows[0];const ok=await verifyPassword(p,user?.password_hash||dummy);if(!user||!ok)return res.status(401).json({message:'E-mail ou senha incorretos.'});await issue(req,res,user);}));
app.post('/api/logout',wrap(async(req,res)=>{const token=sessionToken(req.headers.cookie);if(token)await pool.execute('DELETE FROM sessions WHERE token_hash=?',[hashToken(token)]);res.clearCookie('finalert_session',{...cookieOpts,maxAge:undefined}).json({ok:true});}));
app.post('/api/recover',throttle,wrap(async(req,res)=>{
 const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'';const {code,password}=req.body||{};
 if(!emailValid(email)||!passwordValid(password)||typeof code!=='string'||! /^[a-f0-9]{64}$/.test(code))return res.status(400).json({message:'Dados de recuperação inválidos.'});
 const conn=await pool.getConnection();try{await conn.beginTransaction();const [rows]=await conn.execute('SELECT u.id FROM users u JOIN recovery_codes r ON r.user_id=u.id WHERE u.email=? AND r.code_hash=? FOR UPDATE',[email,hashToken(code)]);
 if(!rows.length){await conn.rollback();return res.status(400).json({message:'Dados de recuperação inválidos.'});}
 const id=rows[0].id;await conn.execute('UPDATE users SET password_hash=? WHERE id=?',[await hashPassword(password),id]);await conn.execute('DELETE FROM recovery_codes WHERE user_id=?',[id]);await conn.execute('DELETE FROM sessions WHERE user_id=?',[id]);await conn.execute('DELETE FROM push_subscriptions WHERE user_id=?',[id]);await conn.commit();res.clearCookie('finalert_session',{...cookieOpts,maxAge:undefined}).json({ok:true});
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.use('/api',wrap(async(req,res,next)=>{const token=sessionToken(req.headers.cookie);if(!token)return res.status(401).json({message:'Entre na sua conta.'});const [rows]=await pool.execute('SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()',[hashToken(token)]);if(!rows.length)return res.status(401).json({message:'Sessão expirada.'});req.user=rows[0];next();}));
installNotificationApi(app,pool);
app.post('/api/recovery-code',throttle,wrap(async(req,res)=>{
 const p=req.body?.password;if(!passwordValid(p))return res.status(400).json({message:'Informe a senha atual.'});
 const [rows]=await pool.execute('SELECT password_hash FROM users WHERE id=?',[req.user.id]);if(!rows.length||!await verifyPassword(p,rows[0].password_hash))return res.status(403).json({message:'Senha incorreta.'});
 const code=newToken();await pool.execute('INSERT INTO recovery_codes(user_id,code_hash) VALUES(?,?) ON DUPLICATE KEY UPDATE code_hash=VALUES(code_hash)',[req.user.id,hashToken(code)]);res.json({code});
}));
app.get('/api/session',(req,res)=>res.json({user:req.user}));
app.get('/api/state',wrap(async(req,res)=>{const [rows]=await pool.execute('SELECT data,revision FROM financial_state WHERE user_id=?',[req.user.id]);const row=rows[0];res.json(row?{data:typeof row.data==='string'?JSON.parse(row.data):row.data,revision:row.revision}:{data:emptyData(),revision:null});}));
app.put('/api/state',wrap(async(req,res)=>{const {data,revision}=req.body||{};if(revision!==null&&(!Number.isInteger(revision)||revision<1||revision>=4294967295))return res.status(400).json({message:'Revisão inválida.'});try{validateBackup(makeBackup(data));}catch(e){return res.status(400).json({message:e.message});}let saved;try{saved=await saveState(pool,req.user.id,data,revision);}catch(e){if(e.code==='ER_DUP_ENTRY')return res.status(409).json({message:'Conflito de sincronização.'});throw e;}if(!saved)return res.status(409).json({message:'Conflito de sincronização.'});res.json({data,revision:revision===null?1:revision+1});notifyAfterSave(pool,req.user.id);}));
app.use('/api', (_req,res)=>res.status(404).json({message:'Rota não encontrada.'}));
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
app.use((err,req,res,next)=>{console.error(err.code||err.type||'Erro interno');res.status(err.status===413?413:err.status===400?400:500).json({message:err.status===413?'Dados excedem o limite.':err.status===400?'Requisição inválida.':err.code==='ER_NO_SUCH_TABLE'?'Tabela ausente no MySQL. Importe database/schema.sql novamente sem apagar o banco.':err.code==='ER_BAD_FIELD_ERROR'?'Estrutura do banco desatualizada. Confira database/schema.sql.':'Erro no servidor. Confira o terminal da API e a configuração do MySQL.'});});
await pool.query('SELECT 1');
const port = Number(process.env.PORT || process.env.API_PORT || 3001);
app.listen(port, hosted ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('FinAlert ativo na porta ' + port + ' com conexão TLS ao banco na nuvem.');
});

