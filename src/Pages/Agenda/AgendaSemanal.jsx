import { useEffect, useMemo, useState, useRef } from 'react';
import { supabase } from '../../api/supabaseClient.js';
import Header from '../../Componentes/Header/Header.jsx';
import { Link } from 'react-router-dom';
import {
  abrirWhatsApp,
  copiarTexto,
  montarTextoLembreteDeAgendamento,
} from '../../utils/whatsapp.jsx';

import { BellRing, CalendarClock, CalendarDays, Printer } from 'lucide-react';
import { createLogger } from '../../lib/logger.js';
import { useAuth } from '../../context/AuthContext';

const logger = createLogger('AgendaSemanal');

// --- helpers simples ---
function hojeISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 10); // YYYY-MM-DD
}
function formatarBRDataISO(iso) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR');
}
const formatarDiaSemana = (dataISO) => {
  const diaSemana = new Date(`${dataISO}T12:00:00`).toLocaleDateString(
    'pt-BR',
    {
      weekday: 'long',
    }
  );

  return diaSemana.charAt(0).toUpperCase() + diaSemana.slice(1);
};

//🟣 telefone válido?
function temTelefone(ag) {
  const tel = (ag?.clientes?.telefone || ag?.telefone || '').toString();
  return tel.replace(/\D/g, '').length >= 10;
}

// 🟣 conta total / com telefone / sem telefone / enviados (usaremos depois)
function contarDia(ags, enviadosSessao = new Set()) {
  const total = ags.length;
  const comTel = ags.filter(temTelefone).length;
  const semTel = total - comTel;
  const enviados = ags.filter((ag) => enviadosSessao.has(String(ag.id))).length; // por enquanto deve dar 0
  return { total, comTel, semTel, enviados };
}

function formatarValorBR(v) {
  if (v == null) return '';
  const n = Number(v);
  return Number.isFinite(n)
    ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : String(v);
}
// retorna { ano, semana } no padrão ISO
function getISOWeekInfo(dateISO) {
  const d = new Date(dateISO + 'T12:00:00');
  // ISO week: quinta-feira como referência
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7; // 0=segunda
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const firstThursdayDayNr = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstThursdayDayNr + 3);
  const week =
    1 + Math.round((target - firstThursday) / (7 * 24 * 3600 * 1000));
  return { ano: target.getFullYear(), semana: week };
}

export default function AgendaSemanal() {
  const { empresaId, loadingEmpresa, erroEmpresa } = useAuth();
  const [agendamentos, setAgendamentos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [dataPesquisa, setDataPesquisa] = useState('');
  const [nomePesquisa, setNomePesquisa] = useState('');
  const [aviso, setAviso] = useState({
    aberto: false,
    mensagem: '',
  });

  const [fila, setFila] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [avisoFila, setAvisoFila] = useState('');

  const operacaoEmAndamento = useRef(false);
  const versaoFila = useRef(0);

  useEffect(() => {
    versaoFila.current += 1;
    setFila(null);
    setAvisoFila('');
  }, [empresaId, loadingEmpresa, erroEmpresa, dataPesquisa]);

  const abrirAviso = (mensagem) => {
    setAviso({
      aberto: true,
      mensagem,
    });
  };

  const fecharAviso = () => {
    setAviso({
      aberto: false,
      mensagem: '',
    });
  };

  const enviarUm = async (ag) => {
    if (operacaoEmAndamento.current) return;

    if (loadingEmpresa || erroEmpresa || !empresaId) {
      abrirAviso(erroEmpresa || 'Aguarde o carregamento do salão.');
      return;
    }

    if (ag?.empresa_id !== empresaId) {
      abrirAviso('O agendamento não pertence ao salão atual.');
      return;
    }

    if (ag.status_agendamento !== 'agendado') {
      abrirAviso('Somente atendimentos agendados recebem lembretes.');
      return;
    }

    operacaoEmAndamento.current = true;
    setEnviando(true);
    setAvisoFila('');

    const versaoAtual = versaoFila.current;

    try {
      const nome = ag.clientes?.nome || 'Cliente';
      const telefone = String(ag.clientes?.telefone || '').replace(/\D/g, '');

      const texto = montarTextoLembreteDeAgendamento(ag);

      const nacional = [10, 11].includes(telefone.length);
      const internacional =
        [12, 13].includes(telefone.length) && telefone.startsWith('55');

      if (!nacional && !internacional) {
        const copiou = await copiarTexto(texto);

        if (versaoFila.current === versaoAtual) {
          setAvisoFila(
            `Telefone inválido para ${nome}. ${
              copiou ? 'Mensagem copiada. ' : ''
            }Use “Pular cliente” para continuar.`
          );
        }

        return;
      }

      const numero = nacional ? `55${telefone}` : telefone;

      abrirWhatsApp(numero, texto);

      // Registra uma solicitação de abertura, sem confirmar o envio.
      setFila((atual) => {
        if (
          !atual ||
          versaoFila.current !== versaoAtual ||
          atual.lista[atual.indice]?.id !== ag.id
        ) {
          return atual;
        }

        return { ...atual, indice: atual.indice + 1 };
      });

      const { error } = await supabase.from('lembretes_enviados').insert([
        {
          empresa_id: empresaId,
          agendamento_id: ag.id,
          cliente_id: ag.cliente_id,
          cliente_nome: nome,
          telefone: numero,
          mensagem: texto,
          tipo: 'lembrete_agendamento',
          status: 'abertura_solicitada',
        },
      ]);

      if (error) throw error;
    } catch (error) {
      logger.error('Erro na solicitação do lembrete:', error);

      if (versaoFila.current === versaoAtual) {
        setAvisoFila(
          'Não foi possível concluir o registro. Confira o WhatsApp e o histórico antes de repetir.'
        );
      }
    } finally {
      operacaoEmAndamento.current = false;
      setEnviando(false);
    }
  };

  const iniciarFila = (lista) => {
    if (operacaoEmAndamento.current || fila) return;

    if (loadingEmpresa || erroEmpresa || !empresaId) {
      abrirAviso(erroEmpresa || 'Aguarde o carregamento do salão.');
      return;
    }

    const agendados = lista.filter(
      (ag) => ag.status_agendamento === 'agendado'
    );

    if (agendados.length === 0) {
      abrirAviso('Não há atendimentos agendados para enviar lembretes.');
      return;
    }

    if (agendados.some((ag) => ag.empresa_id !== empresaId)) {
      abrirAviso('Há um agendamento que não pertence ao salão atual.');
      return;
    }

    versaoFila.current += 1;
    setAvisoFila('');
    setFila({ lista: [...agendados], indice: 0 });

    // Abre a primeira conversa diretamente no clique.
    enviarUm(agendados[0]);
  };

  const pularCliente = () => {
    if (operacaoEmAndamento.current) return;

    setAvisoFila('');
    setFila((atual) =>
      atual ? { ...atual, indice: atual.indice + 1 } : atual
    );
  };

  const fecharFila = () => {
    if (operacaoEmAndamento.current) return;

    versaoFila.current += 1;
    setFila(null);
    setAvisoFila('');
  };

  const imprimirSemana = (ano, numeroSemana) => {
    const idSemana = `semana-${ano}-${numeroSemana}`;
    const elementoSemana = document.getElementById(idSemana);

    if (!elementoSemana) {
      abrirAviso('Não foi possível localizar esta semana para impressão.');
      return;
    }

    const janelaImpressao = window.open('', '_blank', 'width=900,height=700');

    if (!janelaImpressao) {
      abrirAviso(
        'Não foi possível abrir a impressão. Verifique se o navegador bloqueou a nova janela.'
      );

      return;
    }

    const estilosDaPagina = Array.from(
      document.querySelectorAll('link[rel="stylesheet"], style')
    )
      .map((estilo) => estilo.outerHTML)
      .join('');

    janelaImpressao.document.write(`
    <!DOCTYPE html>

    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />

        <title>Agenda — Semana ${numeroSemana} de ${ano}</title>

        ${estilosDaPagina}

        <style>
          body {
            margin: 0;
            padding: 24px;
            background: white;
            color: #2f3136;
            font-family: Poppins, Arial, sans-serif;
          }

          button {
            display: none !important;
          }

          th:last-child,
          td:last-child {
            display: none !important;
          }

          section {
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }

          @page {
            size: A4;
            margin: 15mm;
          }
        </style>
      </head>

      <body>
        <h1 style="margin-bottom: 20px; color: #0D4C85;">
          Agenda Semanal
        </h1>

        ${elementoSemana.outerHTML}
      </body>
    </html>
  `);

    janelaImpressao.document.close();

    janelaImpressao.onload = () => {
      janelaImpressao.focus();
      janelaImpressao.print();
      janelaImpressao.close();
    };
  };
  useEffect(() => {
    let ativo = true;

    setAgendamentos([]);

    if (loadingEmpresa || erroEmpresa || !empresaId) {
      setCarregando(false);

      return () => {
        ativo = false;
      };
    }

    const buscarAgendamentos = async () => {
      setCarregando(true);

      try {
        let consulta = supabase
          .from('agendamentos')
          .select(
            `
    id, empresa_id, data, horario, servico, valor,
    pagamento, obs, cliente_id, status_agendamento,
    clientes (id, nome, telefone)
    `
          )
          .eq('empresa_id', empresaId);

        if (dataPesquisa) {
          consulta = consulta.eq('data', dataPesquisa);
        } else {
          consulta = consulta.gte('data', hojeISO());
        }

        const { data, error } = await consulta
          .order('data', { ascending: true })
          .order('horario', { ascending: true });

        if (error) throw error;

        if (ativo) setAgendamentos(data || []);
      } catch (error) {
        logger.error('Erro ao buscar agendamentos:', error);

        if (ativo) {
          setAgendamentos([]);
          abrirAviso('Não foi possível carregar os agendamentos.');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    };

    buscarAgendamentos();

    return () => {
      ativo = false;
    };
  }, [empresaId, loadingEmpresa, erroEmpresa, dataPesquisa]);

  const agendamentosFiltrados = useMemo(() => {
    const normalizar = (texto) =>
      String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase('pt-BR')
        .trim();

    const busca = normalizar(nomePesquisa);

    if (dataPesquisa || !busca) return agendamentos;

    return agendamentos.filter((ag) =>
      normalizar(ag.clientes?.nome).includes(busca)
    );
  }, [agendamentos, nomePesquisa, dataPesquisa]);

  // Agrupa por semana (ISO) e por dia
  const semanas = useMemo(() => {
    const mapa = new Map(); // chave: `${ano}-W${semana}`
    for (const ag of agendamentosFiltrados) {
      const { ano, semana } = getISOWeekInfo(ag.data);
      const chave = `${ano}-W${String(semana).padStart(2, '0')}`;
      if (!mapa.has(chave)) mapa.set(chave, { ano, semana, dias: new Map() });
      const grupo = mapa.get(chave);

      // agrupar por dia
      if (!grupo.dias.has(ag.data)) grupo.dias.set(ag.data, []);
      grupo.dias.get(ag.data).push(ag);
    }

    // ordenar dias dentro da semana
    const array = Array.from(mapa.values()).map((sem) => {
      const diasOrdenados = Array.from(sem.dias.entries()).sort((a, b) =>
        a[0] < b[0] ? -1 : 1
      ); // por data asc
      return { ...sem, dias: diasOrdenados };
    });

    // ordenar semanas (a partir da atual, já vem asc)
    array.sort((a, b) => {
      if (a.ano !== b.ano) return a.ano - b.ano;
      return a.semana - b.semana;
    });

    return array;
  }, [agendamentosFiltrados]);

  return (
    <>
      <Header voltarPara="/agendamentos-menu" />

      <div className="main">
        <div className="main-container">
          <div className="container-formulario text-primary">
            <div>
              {' '}
              <h1 className="mb-5 flex items-center gap-2 pb-2 text-lg leading-tight text-primary sm:text-2xl">
                <CalendarDays
                  size={22}
                  className="shrink-0 text-secondary sm:h-6 sm:w-6"
                />

                <span>
                  {dataPesquisa
                    ? 'Agenda — dia selecionado'
                    : 'Agenda Semanal (atual e futura)'}
                </span>
              </h1>
            </div>

            <div className="mb-5 flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-auto">
                <label
                  htmlFor="data-pesquisa-semanal"
                  className="mb-1 block text-sm font-medium text-primary"
                >
                  Escolha uma data para consultar os atendimentos do dia
                </label>

                <input
                  id="data-pesquisa-semanal"
                  type="date"
                  value={dataPesquisa}
                  onChange={(e) => setDataPesquisa(e.target.value)}
                  disabled={enviando || !!fila}
                  className="input-padrao w-full disabled:opacity-50"
                />
              </div>

              {dataPesquisa && (
                <button
                  type="button"
                  onClick={() => setDataPesquisa('')}
                  disabled={enviando || !!fila}
                  className="min-h-10 text-sm text-secondary underline underline-offset-4 disabled:opacity-50"
                >
                  Ver de hoje em diante
                </button>
              )}
            </div>

            {!dataPesquisa && (
              <div className="mb-5">
                <label
                  htmlFor="nome-pesquisa-semanal"
                  className="mb-1 block text-sm font-medium text-primary"
                >
                  Buscar cliente nos atendimentos futuros
                </label>

                <input
                  id="nome-pesquisa-semanal"
                  type="search"
                  value={nomePesquisa}
                  onChange={(e) => setNomePesquisa(e.target.value)}
                  disabled={enviando || !!fila}
                  placeholder="Digite o nome do cliente"
                  className="input-padrao w-full disabled:opacity-50"
                />
              </div>
            )}
            {dataPesquisa && (
              <div className="mb-5">
                <Link
                  to={`/agenda?data=${dataPesquisa}`}
                  className={`inline-flex rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-white hover:bg-primary ${
                    enviando || fila ? 'pointer-events-none opacity-50' : ''
                  }`}
                  aria-disabled={enviando || !!fila}
                  tabIndex={enviando || fila ? -1 : undefined}
                >
                  Agendar neste dia
                </Link>
              </div>
            )}

            {carregando && <div className="text-cinza/80">Carregando…</div>}

            {!carregando && semanas.length === 0 && (
              <div className="text-cinza/80">
                {dataPesquisa
                  ? 'Não há agendamentos no dia selecionado.'
                  : nomePesquisa.trim()
                    ? 'Nenhum atendimento encontrado para esse nome nos atendimentos futuros.'
                    : 'Não há agendamentos futuros.'}
              </div>
            )}
            {!carregando &&
              semanas.map((sem) => (
                <section
                  id={`semana-${sem.ano}-${sem.semana}`}
                  key={`${sem.ano}-${sem.semana}`}
                  className="mb-5 rounded-lg border border-primary/30 bg-white pt-5 shadow-sm"
                >
                  {/* Cabeçalho da semana */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/20 px-3 py-3 sm:px-4 md:flex-nowrap">
                    <h2 className="whitespace-nowrap text-lg font-semibold text-primary sm:text-xl">
                      Semana{' '}
                      <span className="font-bold text-secondary">
                        {sem.semana}
                      </span>{' '}
                      de {sem.ano}
                    </h2>

                    <button
                      type="button"
                      title={`Imprimir ou salvar em PDF a semana ${sem.semana}`}
                      className="btn-icone inline-flex h-9 w-9 shrink-0 items-center justify-center text-secondary md:w-auto md:gap-2 md:px-3"
                      onClick={() => imprimirSemana(sem.ano, sem.semana)}
                      aria-label={`Imprimir ou salvar em PDF a semana ${sem.semana} de ${sem.ano}`}
                    >
                      <Printer size={19} aria-hidden="true" />

                      <span className="hidden whitespace-nowrap text-sm font-medium md:inline">
                        Imprimir / PDF
                      </span>
                    </button>
                  </div>
                  {/* Dias da semana */}
                  <div className="space-y-3 px-3 pb-3 pt-1 sm:px-4">
                    {sem.dias.map(([dataISO, ags]) => (
                      <div key={dataISO}>
                        {/* Cabeçalho do dia */}
                        <div className="mb-1 flex flex-col gap-2 py-1.5 md:flex-row md:items-center md:justify-between">
                          <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-primary sm:text-base">
                            <CalendarClock
                              size={19}
                              className="shrink-0 text-secondary"
                              aria-hidden="true"
                            />

                            <span className="whitespace-nowrap">
                              {formatarBRDataISO(dataISO)}
                              <span className="font-normal text-cinza/70">
                                {' '}
                                • {formatarDiaSemana(dataISO)}
                              </span>
                            </span>
                          </div>

                          <button
                            type="button"
                            title={`Enviar lembretes de ${formatarBRDataISO(dataISO)}`}
                            className="flex h-9 w-full shrink-0 items-center justify-end whitespace-nowrap text-sm text-secondary underline underline-offset-4 disabled:opacity-50 md:w-auto md:gap-2 md:px-3"
                            onClick={() => iniciarFila(ags)}
                            disabled={
                              enviando ||
                              !!fila ||
                              loadingEmpresa ||
                              !!erroEmpresa ||
                              !empresaId ||
                              !ags.some(
                                (ag) => ag.status_agendamento === 'agendado'
                              )
                            }
                            aria-label={`Enviar lembretes do dia ${formatarBRDataISO(dataISO)}`}
                          >
                            Enviar lembrete para todos.
                          </button>
                        </div>

                        {/* Tabela de atendimentos do dia */}
                        <div className="hidden overflow-x-auto rounded-lg border border-primary/30 p-2 md:block">
                          <table className="w-full">
                            <colgroup>
                              <col className="w-[25%]" />
                              <col className="w-[25%]" />
                              <col className="w-[25%]" />
                              <col className="w-[25%]" />
                            </colgroup>

                            <thead>
                              <tr className="bg-primary/5 text-left text-sm font-extrabold uppercase text-primary">
                                <th
                                  scope="col"
                                  className="px-4 py-2 text-xs font-semibold uppercase text-primary"
                                >
                                  Hora
                                </th>

                                <th
                                  scope="col"
                                  className="px-4 py-2 text-xs font-semibold uppercase text-primary"
                                >
                                  Cliente
                                </th>

                                <th
                                  scope="col"
                                  className="px-4 py-2 text-xs font-semibold uppercase text-primary"
                                >
                                  Serviço
                                </th>

                                <th
                                  scope="col"
                                  className="px-2 py-2 text-center text-xs font-semibold uppercase text-primary"
                                >
                                  Lembrete
                                </th>
                              </tr>
                            </thead>

                            <tbody className="text-sm">
                              {ags.map((ag) => (
                                <tr
                                  key={ag.id}
                                  className="transition-colors hover:bg-slate-50"
                                >
                                  {/* Hora */}
                                  <td className="px-4 py-3 align-middle font-semibold text-cinza">
                                    {ag.horario}
                                  </td>

                                  {/* Cliente */}
                                  <td className="break-words px-4 py-3 align-middle text-cinza">
                                    {ag.clientes?.nome || 'Sem nome'}
                                  </td>

                                  {/* Serviço */}
                                  <td className="break-words px-4 py-3 align-middle text-cinza">
                                    {ag.servico || '-'}
                                  </td>

                                  {/* Lembrete individual */}
                                  <td className="px-2 py-3 text-center align-middle">
                                    <button
                                      type="button"
                                      title={`Enviar lembrete para ${
                                        ag.clientes?.nome || 'este cliente'
                                      }`}
                                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-secondary/40 bg-white text-secondary transition hover:bg-secondary/10"
                                      onClick={() => iniciarFila([ag])}
                                      disabled={
                                        enviando ||
                                        !!fila ||
                                        loadingEmpresa ||
                                        !!erroEmpresa ||
                                        !empresaId ||
                                        ag.status_agendamento !== 'agendado'
                                      }
                                      aria-label={`Enviar lembrete para ${
                                        ag.clientes?.nome || 'este cliente'
                                      }`}
                                    >
                                      <BellRing size={19} aria-hidden="true" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* CARDS — TELAS PEQUENAS */}
                        <div className="grid gap-3 md:hidden">
                          {ags.map((ag) => (
                            <div
                              key={ag.id}
                              className="rounded-lg bg-secondary/10 p-4 shadow-sm"
                            >
                              {/* Horário e lembrete */}
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <p className="text-xs text-cinza">Horário</p>

                                  <p className="font-semibold text-primary">
                                    {ag.horario || '-'}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  title={`Enviar lembrete para ${
                                    ag.clientes?.nome || 'este cliente'
                                  }`}
                                  className="btn-icone shrink-0 text-secondary"
                                  onClick={() => iniciarFila([ag])}
                                  disabled={
                                    enviando ||
                                    !!fila ||
                                    loadingEmpresa ||
                                    !!erroEmpresa ||
                                    !empresaId ||
                                    ag.status_agendamento !== 'agendado'
                                  }
                                  aria-label={`Enviar lembrete para ${
                                    ag.clientes?.nome || 'este cliente'
                                  }`}
                                >
                                  <BellRing size={19} aria-hidden="true" />
                                </button>
                              </div>

                              {/* Cliente */}
                              <div className="mt-3">
                                <p className="text-xs text-cinza">Cliente</p>

                                <p className="break-words font-semibold text-primary">
                                  {ag.clientes?.nome || 'Sem nome'}
                                </p>
                              </div>

                              {/* Serviço */}
                              <div className="mt-3">
                                <p className="text-xs text-cinza">Serviço</p>

                                <p className="break-words text-sm text-cinza">
                                  {ag.servico || 'Não informado'}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
          </div>

          {fila && (
            <div
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="titulo-fila-semanal"
            >
              <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
                <h2
                  id="titulo-fila-semanal"
                  className="mb-3 text-lg font-semibold text-primary"
                >
                  Lembretes de agendamentos
                </h2>

                {avisoFila && (
                  <p role="status" className="mb-3 text-sm text-red-600">
                    {avisoFila}
                  </p>
                )}

                {fila.indice < fila.lista.length ? (
                  <>
                    <p className="mb-4 font-semibold text-primary">
                      {fila.lista[fila.indice].clientes?.nome || 'Cliente'}
                      {' · '}
                      {fila.indice + 1} de {fila.lista.length}
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={enviando}
                        onClick={() => enviarUm(fila.lista[fila.indice])}
                        className="rounded-lg bg-primary px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {enviando ? 'Registrando...' : 'Próximo lembrete'}
                      </button>

                      <button
                        type="button"
                        disabled={enviando}
                        onClick={pularCliente}
                        className="text-sm text-secondary underline underline-offset-4 disabled:opacity-50"
                      >
                        Pular cliente
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-primary">
                    {enviando
                      ? 'Registrando último lembrete...'
                      : 'Fila concluída.'}
                  </p>
                )}

                <button
                  type="button"
                  disabled={enviando}
                  onClick={fecharFila}
                  className="mt-5 text-sm text-secondary underline underline-offset-4 disabled:opacity-50"
                >
                  Fechar fila
                </button>
              </div>
            </div>
          )}

          {/* Modal de aviso */}
          {aviso.aberto && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="titulo-aviso"
            >
              <div className="w-full max-w-sm overflow-hidden rounded-lg bg-white shadow-xl">
                <div className="px-5 py-4">
                  <h2
                    id="titulo-aviso"
                    className="text-lg font-semibold text-primary"
                  >
                    Lembretes
                  </h2>
                </div>

                <div className="px-5 py-5">
                  <p className="text-sm leading-relaxed text-cinza">
                    {aviso.mensagem}
                  </p>
                </div>

                <div className="flex justify-end bg-slate-50 px-5 py-3">
                  <button
                    type="button"
                    className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90"
                    onClick={fecharAviso}
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
