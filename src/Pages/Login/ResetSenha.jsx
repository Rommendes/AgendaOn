import { useEffect, useState } from 'react';
import { supabase } from '../../api/supabaseClient';
import { useNavigate } from 'react-router-dom';

export default function ResetSenha() {
  const [senha, setSenha] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [senhaAtualizada, setSenhaAtualizada] = useState(false);
  const navigate = useNavigate();

  const [conta, setConta] = useState(null);
  const [verificandoConta, setVerificandoConta] = useState(true);

  useEffect(() => {
    let ativo = true;

    const verificarConta = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error) throw error;
        if (!data.user) throw new Error('Sessão ausente.');

        if (ativo) setConta(data.user);
      } catch {
        if (ativo) {
          setConta(null);
          setMsg(
            'Não foi possível validar sua sessão. Solicite um novo link de recuperação.'
          );
        }
      } finally {
        if (ativo) setVerificandoConta(false);
      }
    };

    verificarConta();

    return () => {
      ativo = false;
    };
  }, []);

  const salvarNovaSenha = async () => {
    if (salvando || senhaAtualizada) return;

    setMsg('');

    if (verificandoConta || !conta) {
      setMsg('Não foi possível validar a conta. Solicite um novo link.');
      return;
    }

    if (!senha.trim() || senha.length < 6) {
      setMsg('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }

    setSalvando(true);

    try {
      const { data: sessaoAtual, error: erroConta } =
        await supabase.auth.getUser();

      if (erroConta) throw erroConta;

      if (sessaoAtual.user?.id !== conta.id) {
        setConta(null);
        setMsg(
          'A conta desta sessão mudou. Abra um novo link de recuperação para a conta desejada.'
        );
        return;
      }

      const { data, error } = await supabase.auth.updateUser({
        password: senha,
      });

      if (error) throw error;

      if (data.user?.id !== conta.id) {
        setMsg(
          'A resposta não corresponde à conta exibida. Confira a conta antes de continuar.'
        );
        return;
      }

      setSenha('');
      setSenhaAtualizada(true);
      setMsg(`Senha atualizada para ${conta.email}.`);
    } catch (error) {
      setMsg(
        error.message || 'Não foi possível atualizar a senha. Tente novamente.'
      );
    } finally {
      setSalvando(false);
    }
  };

  const voltarAoLogin = async () => {
    if (salvando) return;

    setSalvando(true);

    try {
      const { error } = await supabase.auth.signOut({
        scope: 'local',
      });

      if (error) throw error;

      navigate('/', { replace: true });
    } catch {
      setMsg(
        'Sua senha foi atualizada, mas não foi possível encerrar esta sessão. Tente voltar ao login novamente.'
      );
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md bg-white p-6 sm:p-8">
        <h2 className="text-center text-2xl font-bold uppercase text-primary">
          Redefinir senha
        </h2>
        {verificandoConta ? (
          <p className="mt-4 text-center text-sm text-cinza">
            Verificando sua conta...
          </p>
        ) : conta ? (
          <p className="mt-4 break-words text-center text-sm text-primary">
            Alterando a senha de: <strong>{conta.email}</strong>
          </p>
        ) : null}

        {msg && <p className="mt-4 text-center text-sm">{msg}</p>}

        <div className="mt-6 space-y-4">
          <div>
            <label className="block text-cinza/80">Nova senha</label>
            <input
              type="password"
              className="w-full rounded-lg border border-cinza border-b-secondary p-3 focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="••••••••"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete="new-password"
              disabled={
                salvando || senhaAtualizada || verificandoConta || !conta
              }
            />
          </div>

          <div className="flex justify-center">
            {senhaAtualizada ? (
              <button
                type="button"
                onClick={voltarAoLogin}
                disabled={salvando}
                className="rounded-lg bg-secondary p-3 text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {salvando ? 'Encerrando sessão...' : 'Voltar ao login'}
              </button>
            ) : (
              <button
                type="button"
                onClick={salvarNovaSenha}
                disabled={verificandoConta || !conta || salvando}
                className="rounded-lg bg-secondary p-3 text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {salvando ? 'Salvando...' : 'Salvar nova senha'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
