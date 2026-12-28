# ReleaseHub · atualização da identidade IWS 2026

Esta atualização aplica ao ReleaseHub os elementos de identidade visual definidos no **Brandbook IWS 1.0 (2026)**, preservando a estrutura funcional, as rotas, as permissões e as integrações existentes.

## Tipografia

- **MuseoModerno Bold**: títulos e chamadas principais.
- **Sora Regular**: textos, descrições, formulários e legendas.
- As famílias MuseoModerno e Sora são carregadas pelo Google Fonts no arquivo `frontend/src/brand-theme.css`.

## Paleta institucional

| Uso no brandbook | Cor | Código |
|---|---|---|
| Primária · Azul escuro | Azul escuro | `#01273E` |
| Primária · Turquesa | Turquesa | `#31ACC1` |
| Auxiliar · Roxo | Roxo | `#585A8C` |
| Auxiliar · Amarelo | Amarelo | `#FDB913` |
| Auxiliar · Marrom | Marrom | `#964D22` |
| Auxiliar · Off White | Off White | `#E5E5E5` |

## Grafismo e logotipo

- `frontend/public/brand-grafismo.svg`: grafismo inspirado no ponto da letra “i”, para uso como fundo/marca d'água.
- `frontend/src/assets/images/iws-logo-positive.png`: versão positiva do logotipo oficial, extraída da prancha de aplicações do brandbook.
- `frontend/src/assets/images/iws-logo-inverse.png`: versão invertida do logotipo oficial, para fundos escuros.
- O logotipo não foi redesenhado nem teve suas letras alteradas. As imagens foram recortadas da prancha de versões cromáticas do brandbook (página 47).

## Onde a identidade foi aplicada

- Navegação lateral, cabeçalho de marca e estado ativo dos itens.
- Login e favicon.
- Dashboard, cabeçalhos de páginas, cards, formulários, tabelas, botões e painéis.
- Modo claro e modo escuro, mantendo o azul escuro e o turquesa como base.
- Grafismo institucional em áreas de apoio visual, sem competir com dados operacionais.

## Observações de execução

O pacote não inclui `node_modules`, arquivos `.env`, credenciais locais, `.git` ou cache de ferramentas. Após extrair, instale as dependências com `npm install` na pasta `frontend` e configure as variáveis de ambiente do seu ambiente de implantação. O carregamento das fontes depende de acesso ao Google Fonts.
