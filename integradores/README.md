# Plataforma de Exámenes Integradores — C.E.N. N° 406

**Institución:** Centro Educativo Nonogasta *"Rosario Ocampo de Iribarren"* N° 406  
**Orientación:** Secundario Técnico en Informática Profesional y Personal — Nonogasta, La Rioja  
**Docente Responsable:** Tec. Sup. Guardia Sebastián Nicolás (*Técnico Superior en Sistemas y Redes Informáticas*)  
**Producción Vercel:** https://proyectospersonales-integradores.vercel.app/  
**Repositorio GitHub:** https://github.com/sguardia26/PROYECTOS_PERSONALES/tree/main/integradores

---

## Características Principales

1. **Accesos Personalizados por Asignatura (4 materias):**
   - **Educación Tecnológica I** (Temas 1 al 9 + Laboratorio PSeInt integrado)
   - **Educación Tecnológica II** (Temas 1 al 7 + Laboratorio PSeInt integrado con Arreglos)
   - **Tecnología de la Información y la Comunicación (TIC)** (Temas 1 al 9 + Laboratorio PSeInt integrado con Arreglos y Funciones)
   - **Tecnología de Gestión** (Temas 1 al 7 + Laboratorio interactivo SQL y Modelado de Datos DER)
2. **Evaluación 50% Teoría + 50% Práctica = 100% (Nota 10 — DIEZ):**
   - Mínimo **20 preguntas teóricas** por asignatura (opción única, opción múltiple con varias respuestas correctas y preguntas a desarrollar).
   - **Plataforma PSeInt propia integrada** (`C.E.N. PSeInt Studio`): editor con numeración de líneas, paleta de comandos rápidos PSeInt, consola interactiva de ejecución y evaluador automático por casos de prueba y estructuras.
   - **Laboratorio SQL & DER interactivo** para Tecnología de Gestión con tablas en vivo y ejecución real de consultas `SELECT / WHERE / ORDER BY`.
3. **Flujo Estudiantil y Constancia en `.PDF`:**
   - Identificación obligatoria previa: **Apellido y Nombre**, **Año** y **División**.
   - Temporizador estricto de **70 minutos** con envío automático al finalizar el tiempo.
   - Emisión inmediata de **Constancia Oficial en `.PDF`** personalizada con los logotipos del C.E.N. N° 406 (`LOGO1.png` y `LOGO2.png`), desglose de puntajes, nota final (1–10), auditoría de ciberseguridad y código único de verificación.
4. **Ciberseguridad Anti-Copia:**
   - Activación de pantalla completa, bloqueo de copiar/pegar/cortar, clic derecho y atajos de herramientas de desarrollador.
   - **Regla de 60 segundos:** al cambiar de pestaña o minimizar la ventana corre un contador estricto de 60 segundos basado en reloj real; si se supera el límite el examen queda automáticamente **INVALIDADO (Nota: 0)**.
   - Bloqueo HTTP de acceso directo a `/data/*.json` y ocultamiento de respuestas/soluciones del lado del servidor.
5. **Panel de Administrador Docente (CRUD Total):**
   - Acceso autenticado con token firmado HMAC-SHA256 (`scrypt` + rate-limiting).
   - Revisión detallada de cada entrega, calificación manual de preguntas a desarrollar, ejecución en vivo del código PSeInt del alumno, modificación/recalculación de notas, observaciones docentes, descarga de PDF individual y exportación CSV/JSON.
   - **Agregar, Editar y Eliminar** registros de exámenes, preguntas teóricas, consignas prácticas y configuración de asignaturas/ciberseguridad.

---

## Credenciales del Panel de Administrador

- **Usuario:** `sguardia` (o `admin`)
- **Contraseña inicial:** `CEN406#2026` *(se puede cambiar desde la pestaña "Asignaturas y Ciberseguridad" del Panel Administrador o mediante variables de entorno `ADMIN_USER`, `ADMIN_PASS` y `JWT_SECRET` en Vercel)*

---

## Ejecución Local y Pruebas

Requisitos: **Node.js 18+** (sin dependencias externas obligatorias).

```bash
# Iniciar servidor local en http://localhost:3000
npm start

# Ejecutar suite completa de pruebas automatizadas
npm test
```

## Estructura del Proyecto

- `index.html`, `css/styles.css`, `js/*.js` — Frontend institucional (HTML, CSS4, JavaScript)
- `server.js` y `api/index.js` — Backend Node.js y API Serverless para Vercel
- `lib/pseint-evaluator.js` y `lib/gestion-evaluator.js` — Intérprete PSeInt y motor SQL/DER
- `lib/store.js` y `lib/auth.js` — Base de datos no relacional `.JSON` y seguridad HMAC/scrypt
- `data/*.json` — Base de datos JSON (`config.json`, `subjects.json`, `questions.json`, `submissions.json`)
- `assets/logos/` — Logotipos oficiales del C.E.N. N° 406
