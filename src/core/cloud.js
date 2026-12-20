// Comunicação com o servidor. A sessão é gerenciada por cookie HttpOnly no servidor.
export const configured=true;
export const emptyData=()=>({compromissos:[],ocorrencias:[],pagamentos:[]});
export const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export function decide(local,baseline,remoteRevision){if(canonical(local)===canonical(baseline.data))return 'pull';return remoteRevision===baseline.revision?'push':'conflict';}
export class Cloud {
 constructor(fetcher=(...args)=>globalThis.fetch(...args)){this.fetcher=fetcher;this.session=null;}
 async request(path,method='GET',body){let r;try{r=await this.fetcher('/api/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});}catch{throw Error('Não foi possível conectar. Verifique sua internet e tente novamente.');}let d;try{d=await r.json();}catch{throw Error('Não foi possível conectar. Tente novamente em instantes.');}if(!r.ok){const e=Error(r.status===500?'Não foi possível concluir. Tente novamente em instantes.':d.message||'Não foi possível concluir.');e.status=r.status;throw e;}return d;}
 async login(email,password){return this.session=await this.request('login','POST',{email,password});}
 async signup(email,password){return this.session=await this.request('signup','POST',{email,password});}
 async restore(){try{return this.session=await this.request('session');}catch(e){if(e.status===401)return null;throw e;}}
 async logout(){await this.request('logout','POST');this.session=null;}
 async recoveryCode(password){return this.request('recovery-code','POST',{password});}
 async recover(email,code,password){return this.request('recover','POST',{email,code,password});}
 async read(){return this.request('state');}
 async write(data,revision){return this.request('state','PUT',{data,revision});}
}
