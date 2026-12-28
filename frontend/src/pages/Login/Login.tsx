
import {
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";

import {
  MdLockOutline,
  MdOutlineEmail,
  MdVisibility,
  MdVisibilityOff,
} from "react-icons/md";

import {
  useLocation,
  useNavigate,
} from "react-router-dom";

import marcaVertical from "../../assets/images/brand/IWS_grafismo_vertical.svg";

import {
  buscarSessao,
  login,
} from "../../services/AuthService";

import type {
  AuthUser,
} from "../../services/AuthService";

import "./Login.css";


const TURNSTILE_SITE_KEY =
  "0x4AAAAAAETHPPp2o-cUo82B";


type TurnstileWidgetId =
  string | number;


interface TurnstileOptions {
  sitekey: string;
  action?: string;
  theme?: "light" | "dark" | "auto";

  callback?: (
    token: string
  ) => void;

  "expired-callback"?: () => void;

  "error-callback"?: () => void;
}


function obterDestinoAposLogin(
  usuario: AuthUser,
  origem: string
): string {

  if (
    usuario.role !== "visualizador"
  ) {
    return origem;
  }

  const rotasRestritas = [
    "/environments",
    "/settings",
  ];

  const origemRestrita =
    rotasRestritas.some(
      rota =>
        origem === rota ||
        origem.startsWith(`${rota}/`)
    );

  if (origemRestrita) {
    return "/";
  }

  return origem;
}


declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: TurnstileOptions
      ) => TurnstileWidgetId;

      reset: (
        widgetId?: TurnstileWidgetId
      ) => void;

      remove: (
        widgetId: TurnstileWidgetId
      ) => void;
    };
  }
}


function Login() {

  const navigate =
    useNavigate();

  const location =
    useLocation();

  const [
    email,
    setEmail,
  ] = useState("");

  const [
    senha,
    setSenha,
  ] = useState("");

  const [
    mostrarSenha,
    setMostrarSenha,
  ] = useState(false);

  const [
    carregando,
    setCarregando,
  ] = useState(false);

  const [
    erro,
    setErro,
  ] = useState("");

  const [
    turnstileToken,
    setTurnstileToken,
  ] = useState("");

  const turnstileContainerRef =
    useRef<HTMLDivElement | null>(null);

  const turnstileWidgetRef =
    useRef<TurnstileWidgetId | null>(null);

  const origem =
    (
      location.state as
        | { from?: string }
        | null
    )?.from || "/";


  /*
    Carrega e renderiza
    o Cloudflare Turnstile.
  */

  useEffect(() => {

    let ativo = true;

    function renderizarTurnstile() {

      if (
        !ativo ||
        !turnstileContainerRef.current ||
        !window.turnstile ||
        turnstileWidgetRef.current !== null
      ) {
        return;
      }

      turnstileWidgetRef.current =
        window.turnstile.render(
          turnstileContainerRef.current,
          {
            sitekey: TURNSTILE_SITE_KEY,
            action: "login",
            theme: "light",

            callback: token => {
              if (ativo) {
                setTurnstileToken(token);
                setErro("");
              }
            },

            "expired-callback": () => {
              if (ativo) {
                setTurnstileToken("");
              }
            },

            "error-callback": () => {
              if (ativo) {
                setTurnstileToken("");

                setErro(
                  "Não foi possível concluir a verificação de segurança. Tente novamente."
                );
              }
            },
          }
        );
    }

    const scriptId =
      "cloudflare-turnstile-script";

    let script =
      document.getElementById(
        scriptId
      ) as HTMLScriptElement | null;

    const handleLoad = () => {
      renderizarTurnstile();
    };

    const handleError = () => {
      if (ativo) {
        setErro(
          "Não foi possível carregar a verificação de segurança. Atualize a página e tente novamente."
        );
      }
    };

    if (window.turnstile) {

      renderizarTurnstile();

    } else {

      if (!script) {

        script =
          document.createElement("script");

        script.id = scriptId;

        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

        script.async = true;
        script.defer = true;

        document.head.appendChild(script);
      }

      script.addEventListener(
        "load",
        handleLoad
      );

      script.addEventListener(
        "error",
        handleError
      );
    }

    return () => {

      ativo = false;

      if (script) {
        script.removeEventListener(
          "load",
          handleLoad
        );

        script.removeEventListener(
          "error",
          handleError
        );
      }

      if (
        window.turnstile &&
        turnstileWidgetRef.current !== null
      ) {

        window.turnstile.remove(
          turnstileWidgetRef.current
        );

        turnstileWidgetRef.current = null;
      }
    };

  }, []);


  /*
    Se já existir uma sessão válida,
    redireciona o usuário.
  */

  useEffect(() => {

    let ativo = true;

    async function verificarSessao() {

      try {

        const usuario =
          await buscarSessao();

        if (ativo && usuario) {

          navigate(
            obterDestinoAposLogin(
              usuario,
              origem
            ),
            {
              replace: true,
            }
          );
        }

      } catch {
        // Sem sessão: permanece no login.
      }
    }

    void verificarSessao();

    return () => {
      ativo = false;
    };

  }, [
    navigate,
    origem,
  ]);


  async function handleSubmit(
    event: SyntheticEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    if (!email.trim() || !senha) {

      setErro(
        "Informe seu e-mail e sua senha."
      );

      return;
    }

    if (!turnstileToken) {

      setErro(
        "Conclua a verificação de segurança para entrar."
      );

      return;
    }

    setCarregando(true);
    setErro("");

    try {

      const usuario =
        await login(
          email.trim(),
          senha,
          turnstileToken
        );

      navigate(
        obterDestinoAposLogin(
          usuario,
          origem
        ),
        {
          replace: true,
        }
      );

    } catch (error) {

      setErro(
        error instanceof Error
          ? error.message
          : "Não foi possível entrar."
      );

      setTurnstileToken("");

      if (
        window.turnstile &&
        turnstileWidgetRef.current !== null
      ) {

        window.turnstile.reset(
          turnstileWidgetRef.current
        );
      }

    } finally {

      setCarregando(false);

    }
  }


  return (

    <div className="login-page">

      <div
        className="login-background-graphics"
        aria-hidden="true"
      />

      <main className="login-card">

        <div className="login-brand">

          <div className="login-logo-container">

            <img
              src={marcaVertical}
              alt="Símbolo IWS"
            />

          </div>

          <div className="login-brand-name">

            <span className="login-brand-overline">
              IWS SISTEMAS
            </span>

            <h1>
              IWS ReleaseHub
            </h1>

          </div>

        </div>


        <div className="login-heading">

          <span className="login-eyebrow">
            ACESSO À PLATAFORMA
          </span>

          <h2>
            Bem-vindo(a)
          </h2>

          <p>
            Entre com suas credenciais para acessar o painel.
          </p>

        </div>


        <form
          onSubmit={handleSubmit}
          className="login-form"
        >

          <label htmlFor="login-email">
            E-mail
          </label>

          <div className="login-input">

            <MdOutlineEmail
              size={20}
              aria-hidden="true"
            />

            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="seu@email.com"
              value={email}
              onChange={event =>
                setEmail(event.target.value)
              }
            />

          </div>


          <label htmlFor="login-password">
            Senha
          </label>

          <div className="login-input">

            <MdLockOutline
              size={20}
              aria-hidden="true"
            />

            <input
              id="login-password"
              type={
                mostrarSenha
                  ? "text"
                  : "password"
              }
              autoComplete="current-password"
              placeholder="Digite sua senha"
              value={senha}
              onChange={event =>
                setSenha(event.target.value)
              }
            />

            <button
              type="button"
              className="login-show-password"
              onClick={() =>
                setMostrarSenha(valor => !valor)
              }
              aria-label={
                mostrarSenha
                  ? "Ocultar senha"
                  : "Mostrar senha"
              }
            >

              {mostrarSenha ? (
                <MdVisibilityOff size={20} />
              ) : (
                <MdVisibility size={20} />
              )}

            </button>

          </div>


          <div
            ref={turnstileContainerRef}
            className="login-turnstile"
          />


          {erro && (
            <div
              className="login-error"
              role="alert"
            >
              {erro}
            </div>
          )}


          <button
            type="submit"
            className="login-submit"
            disabled={
              carregando ||
              !turnstileToken
            }
          >

            <span>
              {carregando
                ? "Entrando..."
                : "Entrar"}
            </span>

            {!carregando && (
              <span
                className="login-submit-arrow"
                aria-hidden="true"
              >
                →
              </span>
            )}

          </button>

        </form>


        <footer className="login-footer">

          <div className="login-footer-main">

            <span>
              IWS Sistemas
            </span>

            <span>
              ReleaseHub v1.0.0
            </span>

          </div>

          <span className="login-credit">
            Desenvolvido por Ana Carolina Santi Teixeira • QA
          </span>

        </footer>

      </main>

    </div>

  );
}


export default Login;
