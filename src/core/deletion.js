// Exclui sem tocar em pagamentos existentes. Ocorrência individual recorrente
// fica cancelada; excluir a série inteira encerra qualquer geração futura.
export function deleteCommitment(raw, occurrenceId, mode) {
  const occurrence=raw.ocorrencias.find(o=>o.id===occurrenceId && !o.cancelada);
  const commitment=occurrence&&raw.compromissos.find(c=>c.id===occurrence.compromissoId);
  if(!commitment)throw Error('Conta indisponível.');
  if(!['single','all'].includes(mode))throw Error('Opção de exclusão inválida.');
  const paid=new Set(raw.pagamentos.map(p=>p.ocorrenciaId));
  if(mode==='single' && paid.has(occurrence.id))throw Error('Esta conta possui pagamentos registrados.');
  if(mode==='single' && commitment.recorrencia!=='unica'){
    return {...raw,ocorrencias:raw.ocorrencias.map(o=>o.id===occurrence.id?{...o,cancelada:true}:o)};
  }
  const series=raw.ocorrencias.filter(o=>o.compromissoId===commitment.id);
  const hasPayments=series.some(o=>paid.has(o.id));
  if(commitment.recorrencia==='unica'&&hasPayments)throw Error('Esta conta possui pagamentos registrados.');
  const compromissos=hasPayments
    ?raw.compromissos.map(c=>c.id===commitment.id?{...c,ativo:false}:c)
    :raw.compromissos.filter(c=>c.id!==commitment.id);
  const ocorrencias=raw.ocorrencias.filter(o=>o.compromissoId!==commitment.id||paid.has(o.id));
  return {...raw,compromissos,ocorrencias};
}
