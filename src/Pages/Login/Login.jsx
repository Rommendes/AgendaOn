import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole, LogIn, Mail } from 'lucide-react';

import { useAuth } from '../../context/AuthContext';
import logoAgendaOn from '../../assets/logoAgendaOn.png';

const CHAVE_RECUPERACAO = 'agendaon:recuperacao-senha:v1';
const LIMITE_RECUPERACAO = 2;
const INTERVALO_RECUPERACAO = 60 * 1000;
const ESPERA_RECUPERACAO = 60 * 60 * 1000;

function lerControleRecuperacao() {
  const vazio = {
    tentativas: [],
    bloqueadoAte: 0,
  };

  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_RECUPERACAO) || 'null');

    if (!salvo) return vazio;

    const agora = Date.now();

    return {
      tentativas: Array.isArray(salvo.tentativas)
        ? salvo.tentativas.filter(
            (data) =>
              Number.isFinite(data) &&
              data <= agora &&
              agora - data < ESPERA_RECUPERACAO
          )
        : [],
      bloqueadoAte: Number.isFinite(salvo.bloqueadoAte)
        ? salvo.bloqueadoAte
        : 0,
    };
  } catch {
    return vazio;
  }
}

function salvarControleRecuperacao(controle) {
  try {
    localStorage.setItem(CHAVE_RECUPERACAO, JSON.stringify(controle));
  } catch {
    // O controle em memória continua funcionando nesta página.
  }
}

const Login = () => {
  const navigate = useNavigate();

  const { login, user, loading, resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [tipoMensagem, setTipoMensagem] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [enviandoRecuperacao, setEnviandoRecuperacao] = useState(false);
  const recuperacaoEmAndamento = useRef(false);

  const [controleRecuperacao, setControleRecuperacao] = useState(
    lerControleRecuperacao
  );
  const [agora, setAgora] = useState(Date.now);

  useEffect(() => {
    const atualizarRelogio = () => setAgora(Date.now());

    const sincronizarControle = (evento) => {
      if (evento.key === CHAVE_RECUPERACAO || evento.key === null) {
        setControleRecuperacao(lerControleRecuperacao());
        atualizarRelogio();
      }
    };

    const intervalo = window.setInterval(atualizarRelogio, 1000);
    window.addEventListener('storage', sincronizarControle);

    return () => {
      window.clearInterval(intervalo);
      window.removeEventListener('storage', sincronizarControle);
    };
  }, []);

  const tentativasRecentes = controleRecuperacao.tentativas.filter(
    (data) => agora - data < ESPERA_RECUPERACAO
  );

  const ultimaTentativa = tentativasRecentes.at(-1) || 0;

  const liberadoEm = Math.max(
    controleRecuperacao.bloqueadoAte,
    ultimaTentativa ? ultimaTentativa + INTERVALO_RECUPERACAO : 0,
    tentativasRecentes.length >= LIMITE_RECUPERACAO
      ? ultimaTentativa + ESPERA_RECUPERACAO
      : 0
  );

  const segundosRestantes = Math.max(0, Math.ceil((liberadoEm - agora) / 1000));

  const recuperacaoBloqueada = segundosRestantes > 0;

  const tempoRestante = `${Math.floor(segundosRestantes / 60)}:${String(
    segundosRestantes % 60
  ).padStart(2, '0')}`;

  useEffect(() => {
    if (!loading && user) {
      navigate('/home', { replace: true });
    }
  }, [loading, user, navigate]);

  const handleLogin = async (e) => {
    e.preventDefault();

    setMensagem('');
    setTipoMensagem('');

    if (!email.trim() || !password.trim()) {
      setMensagem('Preencha o e-mail e a senha.');
      setTipoMensagem('erro');
      return;
    }

    try {
      setSubmitting(true);

      await login(email.trim(), password);

      navigate('/home', { replace: true });
    } catch {
      setMensagem('E-mail ou senha inválidos.');
      setTipoMensagem('erro');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSenha = async () => {
    if (recuperacaoEmAndamento.current || submitting || enviandoRecuperacao) {
      return;
    }

    setMensagem('');
    setTipoMensagem('');

    const emailNormalizado = email.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado)) {
      setMensagem('Digite um e-mail válido para recuperar sua senha.');
      setTipoMensagem('erro');
      return;
    }

    const instante = Date.now();
    setAgora(instante);

    if (instante < liberadoEm) {
      setMensagem('Aguarde o tempo indicado antes de solicitar outro link.');
      setTipoMensagem('erro');
      return;
    }

    recuperacaoEmAndamento.current = true;
    setEnviandoRecuperacao(true);

    const recentes = controleRecuperacao.tentativas.filter(
      (data) => instante - data < ESPERA_RECUPERACAO
    );

    const novasTentativas = [...recentes, instante];

    const novoControle = {
      tentativas: novasTentativas,
      bloqueadoAte:
        novasTentativas.length >= LIMITE_RECUPERACAO
          ? instante + ESPERA_RECUPERACAO
          : 0,
    };

    setControleRecuperacao(novoControle);
    salvarControleRecuperacao(novoControle);

    try {
      await resetPassword(emailNormalizado);

      setMensagem(
        'Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha. Confira também o Spam.'
      );
      setTipoMensagem('sucesso');
    } catch (error) {
      const limiteAtingido =
        Number(error?.status) === 429 ||
        error?.code === 'over_email_send_rate_limit' ||
        error?.code === 'over_request_rate_limit';

      if (limiteAtingido) {
        const controleBloqueado = {
          ...novoControle,
          bloqueadoAte: Date.now() + ESPERA_RECUPERACAO,
        };

        setControleRecuperacao(controleBloqueado);
        salvarControleRecuperacao(controleBloqueado);

        setMensagem(
          'Limite de solicitações atingido. Aguarde 60 minutos antes de tentar novamente.'
        );
      } else {
        setMensagem(
          'Não foi possível solicitar o link. Confira sua conexão e aguarde o tempo indicado antes de tentar novamente.'
        );
      }

      setTipoMensagem('erro');
    } finally {
      recuperacaoEmAndamento.current = false;
      setEnviandoRecuperacao(false);
      setAgora(Date.now());
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-primary/5">
        <p className="text-sm font-medium text-primary">Carregando...</p>
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/20 via-white to-secondary/20 px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-primary/35 bg-white p-6 shadow-xl sm:p-8">
        <div className="text-center">
          <img
            src={logoAgendaOn}
            alt="AgendaOn"
            className="mx-auto h-auto w-52"
          />

          <h1 className="mt-5 text-2xl font-bold text-primary">
            Acesse sua conta
          </h1>

          <p className="mt-1 text-sm text-cinza/70">
            Entre para gerenciar sua agenda e seus clientes.
          </p>
        </div>

        <form onSubmit={handleLogin} className="mt-7 space-y-5">
          {mensagem && (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-lg border px-3 py-2 text-center text-sm ${
                tipoMensagem === 'sucesso'
                  ? 'border-green-200 bg-green-50 text-green-700'
                  : 'border-red-200 bg-red-50 text-red-600'
              }`}
            >
              {mensagem}
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-1 block text-sm font-medium text-primary"
            >
              E-mail
            </label>

            <div className="relative">
              <Mail
                size={18}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary"
              />

              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-padrao w-full pl-10"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-sm font-medium text-primary"
            >
              Senha
            </label>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary"
              />

              <input
                id="password"
                type={mostrarSenha ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Digite sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-padrao w-full pl-10 pr-11"
                required
              />

              <button
                type="button"
                onClick={() => setMostrarSenha((anterior) => !anterior)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-cinza/60 transition hover:text-primary"
                aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                title={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {mostrarSenha ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || enviandoRecuperacao}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-secondary px-4 font-medium text-white shadow-md transition hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LogIn size={19} />

            {submitting ? 'Entrando...' : 'Entrar'}
          </button>

          <div className="space-y-2 text-center">
            <button
              type="button"
              onClick={handleResetSenha}
              disabled={
                submitting || enviandoRecuperacao || recuperacaoBloqueada
              }
              className="w-full text-center text-sm font-medium text-primary underline-offset-4 transition hover:text-secondary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              {enviandoRecuperacao
                ? 'Enviando link...'
                : recuperacaoBloqueada
                  ? `Tente novamente em ${tempoRestante}`
                  : 'Esqueci minha senha'}
            </button>

            {(tentativasRecentes.length > 0 || recuperacaoBloqueada) && (
              <p className="text-xs text-cinza/70">
                Solicitações neste navegador: {tentativasRecentes.length} de{' '}
                {LIMITE_RECUPERACAO} na última hora.
              </p>
            )}

            {tentativasRecentes.length >= LIMITE_RECUPERACAO && (
              <p className="text-xs text-cinza/70">
                Limite local atingido. Aguarde o contador para solicitar outro
                link.
              </p>
            )}
          </div>
        </form>
      </section>
    </main>
  );
};

export default Login;
