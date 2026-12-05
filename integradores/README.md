# Plataforma de Exámenes Integradores — C.E.N. N° 406

**Institución:** Centro Educativo Nonogasta *"Rosario Ocampo de Iribarren"* N° 406  
**Orientación:** Secundario Técnico en Informática Profesional y Personal — Nonogasta, La Rioja  
**Divisiones Habilitadas:** `1° DIV.` y `2° DIV.`  
**Docente Responsable:** Tec. Sup. Guardia Sebastián Nicolás (*Técnico Superior en Sistemas y Redes Informáticas*)  
**Producción Vercel:** https://proyectospersonales-integradores.vercel.app/  
**Repositorio GitHub:** https://github.com/sguardia26/PROYECTOS_PERSONALES/tree/main/integradores

---

## Características Principales

1. **Accesos Personalizados por Asignatura (4 materias):**
   - **Educación Tecnológica I:** 20 preguntas teóricas aleatorias (de 30) + **1 práctica aleatoria PSeInt (50%) con Estructura Secuencial** (banco de 6 consignas).
   - **Educación Tecnológica II:** 20 preguntas teóricas aleatorias (de 30) + **1 práctica aleatoria PSeInt (50%) con Estructuras Selectivas (simple, doble y múltiple)** (banco de 6 consignas).
   - **Tecnología de la Información y la Comunicación (TIC):** 20 preguntas teóricas aleatorias (de 30) + **1 práctica aleatoria PSeInt (50%) con Estructuras Repetitivas (`Para`, `Mientras` o `Repetir`)** (banco de 6 consignas).
   - **Tecnología de Gestión:** 20 preguntas teóricas aleatorias (de 30) + **1 situación problema aleatoria (50%)** para construir en vivo el **Diagrama de Casos de Uso (UML — 25%)** y el **Diagrama Entidad-Relación DER para Base de Datos (25%)** con vista previa SVG en tiempo real.
2. **Criterios de Evaluación Pedagógicos (50% Teoría + 50% Práctica = 100% / Nota 10 DIEZ):**
   - **Aleatoriedad Total:** Cada estudiante recibe 20 preguntas teóricas seleccionadas aleatoriamente del banco de 30 (con orden y opciones barajadas) y 1 único ejercicio práctico aleatorio, evitando evaluaciones idénticas.
   - **Pensamiento Crítico en Desarrollo:** Las preguntas abiertas se validan reconociendo la argumentación con palabras propias, sinónimos conceptuales y acercamiento a la definición técnica (siempre revisables por el docente).
   - **Lógica Libre en PSeInt:** La corrección práctica respeta la manera de programar de cada estudiante (nombres de variables, `<-` o `=`, `Para`/`Mientras`/`Repetir`, `Si`/`Segun`) y suma puntos progresivos según el desarrollo lógico hacia el resultado final.
3. **Flujo Estudiantil, Temporizador de 70 Minutos y Constancia `.PDF`:**
   - Identificación previa obligatoria: **Apellido y Nombre**, **Año** y **División (`1° DIV.` / `2° DIV.`)**.
   - Temporizador de **70 minutos** con envío automático al finalizar el tiempo.
   - Emisión de **Constancia Oficial en `.PDF`** personalizada con ambos logotipos del C.E.N. N° 406.
4. **Ciberseguridad Anti-Copia:**
   - Pantalla completa obligatoria, bloqueo de copiar/pegar/cortar, clic derecho y DevTools.
   - **Regla de 60 segundos:** al cambiar de pestaña o minimizar corre un contador estricto; superados los 60 segundos, el examen queda automáticamente **INVALIDADO (Nota: 0)**.
   - Carpeta `data/*.json` aislada fuera de `public/` para impedir el acceso HTTP directo a claves o soluciones.
5. **Panel de Administrador Docente (CRUD Completo):**
   - Usuario: `sguardia` (o `admin`) · Contraseña inicial: `CEN406#2026`.
   - Visualización y calificación de entregas, prueba en vivo de código PSeInt, visualización SVG de diagramas Casos de Uso + DER entregados, descarga PDF, exportación CSV/JSON y CRUD completo de entregas, preguntas, prácticas y configuración.

---

## Ejecución Local y Pruebas

```bash
npm start   # Inicia en http://localhost:3000
npm test    # Ejecuta la suite completa de pruebas automatizadas
```
