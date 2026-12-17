import { Link } from 'react-router-dom';

import logoAgendaOn from '../assets/logoAgendaOn.png';
import BotaoSair from '../Componentes/BotaoSair/index.jsx';

import {
  CalendarDays,
  UsersRound,
  MessagesSquare,
  Wallet,
  ArrowUpRight,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';

const modulos = [
  {
    titulo: 'Agendamentos',
    descricao: 'Gerencie seus atendimentos',
    rota: '/agendamentos-menu',
    icone: CalendarDays,
  },
  {
    titulo: 'Clientes',
    descricao: 'Cuide de cada cliente',
    rota: '/clientes-menu',
    icone: UsersRound,
  },
  {
    titulo: 'Comunicação',
    descricao: 'Lembretes e mensagens',
    rota: '/comunicacao-menu',
    icone: MessagesSquare,
  },
  {
    titulo: 'Financeiro',
    descricao: 'Pagamentos e extratos',
    rota: '/financeiro-menu',
    icone: Wallet,
  },
];

export default function Home() {
  const { empresa, papel, erroEmpresa } = useAuth();

  return (
    <div className="bg-background min-h-screen px-4 py-5">
      <div className="mx-auto max-w-4xl">
        {/* CABEÇALHO */}
        <header className="border-border-divider flex items-center justify-between border-b pb-5">
          <img src={logoAgendaOn} alt="AgendaOn" className="h-auto w-36" />

          {empresa && (
            <div className="bg-primary-soft flex h-10 w-10 items-center justify-center rounded-full font-semibold text-primary">
              {empresa.nome?.charAt(0).toUpperCase()}
            </div>
          )}
        </header>

        {/* IDENTIFICAÇÃO DA EMPRESA */}
        <section className="mb-6 mt-6">
          <p className="text-sm text-gray-500">Seu espaço de gestão</p>

          <h1 className="mt-1 text-2xl font-semibold text-primary sm:text-3xl">
            {empresa?.nome || 'Bem-vinda ao AgendaOn'}
          </h1>

          {papel && (
            <p className="mt-1 text-xs capitalize text-gray-500">{papel}</p>
          )}

          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            Organize seus atendimentos e acompanhe seu negócio.
          </p>

          {erroEmpresa && (
            <p
              role="alert"
              className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600"
            >
              {erroEmpresa}
            </p>
          )}
        </section>

        {/* MÓDULOS */}
        <nav
          aria-label="Módulos do AgendaOn"
          className="grid grid-cols-2 gap-3 sm:gap-4"
        >
          {modulos.map(({ titulo, descricao, rota, icone: Icone }) => (
            <Link
              key={rota}
              to={rota}
              className="bg-surface border-border-card group flex min-w-0 flex-col rounded-2xl border p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:p-5"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="bg-primary-light flex h-10 w-10 items-center justify-center rounded-xl text-primary sm:h-12 sm:w-12">
                  <Icone size={22} strokeWidth={1.8} />
                </div>

                <ArrowUpRight
                  size={16}
                  className="shrink-0 text-secondary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                />
              </div>

              <h2 className="break-words text-sm font-semibold text-primary sm:text-lg">
                {titulo}
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-gray-600 sm:text-sm">
                {descricao}
              </p>
            </Link>
          ))}
        </nav>

        {/* RODAPÉ */}
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-gray-500 sm:text-sm">
            Mais que agenda, sua parceira de gestão.
          </p>

          <BotaoSair />
        </footer>
      </div>
    </div>
  );
}
