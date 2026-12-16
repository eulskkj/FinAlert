// Relational projection is replaced atomically with the revisioned state.
export async function saveState(pool,userId,data,revision){
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const json=JSON.stringify(data);
  const [r]=revision===null?await conn.execute('INSERT INTO financial_state(user_id,revision,data) VALUES(?,1,?)',[userId,json]):await conn.execute('UPDATE financial_state SET data=?,revision=revision+1 WHERE user_id=? AND revision=?',[json,userId,revision]);
  if(!r.affectedRows){await conn.rollback();return false;}
  for(const table of ['payments','occurrences','commitments']) await conn.execute(`DELETE FROM ${table} WHERE user_id=?`,[userId]);
  for(const c of data.compromissos) await conn.execute('INSERT INTO commitments(user_id,id,name,amount,category,recurrence,start_date,payload) VALUES(?,?,?,?,?,?,?,?)',[userId,c.id,c.nome,c.valor,c.categoria,c.recorrencia,c.inicio,JSON.stringify(c)]);
  for(const o of data.ocorrencias) await conn.execute('INSERT INTO occurrences(user_id,id,commitment_id,seq,amount,due_date,payload) VALUES(?,?,?,?,?,?,?)',[userId,o.id,o.compromissoId,o.seq,o.valor,o.vencimento,JSON.stringify(o)]);
  for(const p of data.pagamentos) await conn.execute('INSERT INTO payments(user_id,id,occurrence_id,amount,paid_date,payload) VALUES(?,?,?,?,?,?)',[userId,p.id,p.ocorrenciaId,p.valor,p.data,JSON.stringify(p)]);
  await conn.commit();return true;
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}
