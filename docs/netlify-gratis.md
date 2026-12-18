# Netlify en plan gratis

El plan gratis trae 300 créditos al mes. Lo que los gasta en Famparis:

| Qué | Costo | Cómo lo cuidamos |
|---|---|---|
| Publicar a producción (cada push a `main` que cambie la app) | 15 créditos | `netlify.toml` tiene `ignore`: si el commit solo toca `docs/`, `test/`, `tools/` o el README, no se publica. Juntar varios cambios en un solo merge. |
| Llamadas a las funciones (`/api/*`) | 2 créditos por cada 10.000 | La app pregunta cada 60 s, solo con la pestaña visible, al volver a ella y con «Actualizar ahora». |
| Tiempo de las funciones | 10 créditos por GB-hora (1 GB por defecto) | Respuesta en caché 20 s, 2 lecturas a Google por actualización. |
| Ramas y deploy previews | 0 créditos | Probar en una rama antes de pasar a `main`. |
| «Actualizar ahora» | 1 llamada a `sincronizar` + ~6 lecturas de seguimiento | La tarea de correos corre en Claude, no en Netlify; no se repite antes de 2 minutos. |

Cuenta aproximada: una pestaña abierta 4 horas al día son ~7.200 llamadas al mes (≈ 1,5 créditos) más el tiempo de las funciones. Con preguntas cada 10 s eran ~43.000 llamadas.

Regla práctica: el uso diario va por la versión en Claude (no gasta créditos de Netlify); Netlify queda para entrar desde el celular con la clave.

Si los créditos se acaban, Netlify pausa el sitio hasta el siguiente ciclo. El consumo se ve en Netlify > Team > Usage.
