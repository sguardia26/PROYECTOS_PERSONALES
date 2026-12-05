(function (global) {
  'use strict';

  class ExamSecurityGuard {
    constructor(options = {}) {
      this.awayLimitSeconds = Number(options.awayLimitSeconds || 60);
      this.onWarning = options.onWarning || (() => {});
      this.onAwayTick = options.onAwayTick || (() => {});
      this.onReturn = options.onReturn || (() => {});
      this.onInvalidate = options.onInvalidate || (() => {});

      this.active = false;
      this.invalidated = false;
      this.invalidReason = '';
      this.awayStartedAt = null;
      this.awayReason = '';
      this.awayEvents = [];
      this.copyAttempts = 0;
      this.tickInterval = null;
      this.graceUntil = 0;

      this._onVisibility = this._handleVisibility.bind(this);
      this._onBlur = this._handleBlur.bind(this);
      this._onFocus = this._handleFocus.bind(this);
      this._onFullscreen = this._handleFullscreen.bind(this);
      this._onContextMenu = this._handleContextMenu.bind(this);
      this._onCopyCutPaste = this._handleCopyCutPaste.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onBeforeUnload = this._handleBeforeUnload.bind(this);
    }

    start() {
      if (this.active) return;
      this.active = true;
      this.invalidated = false;
      this.invalidReason = '';
      this.awayStartedAt = null;
      this.awayEvents = [];
      this.copyAttempts = 0;
      // 2.5s grace period when requesting fullscreen at start
      this.graceUntil = Date.now() + 2500;

      document.addEventListener('visibilitychange', this._onVisibility);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('focus', this._onFocus);
      document.addEventListener('fullscreenchange', this._onFullscreen);
      document.addEventListener('contextmenu', this._onContextMenu);
      document.addEventListener('copy', this._onCopyCutPaste);
      document.addEventListener('cut', this._onCopyCutPaste);
      document.addEventListener('paste', this._onCopyCutPaste);
      document.addEventListener('keydown', this._onKeyDown, true);
      window.addEventListener('beforeunload', this._onBeforeUnload);

      this.requestFullscreenSafe();
    }

    stop() {
      this.active = false;
      this._clearAwayTimer();
      document.removeEventListener('visibilitychange', this._onVisibility);
      window.removeEventListener('blur', this._onBlur);
      window.removeEventListener('focus', this._onFocus);
      document.removeEventListener('fullscreenchange', this._onFullscreen);
      document.removeEventListener('contextmenu', this._onContextMenu);
      document.removeEventListener('copy', this._onCopyCutPaste);
      document.removeEventListener('cut', this._onCopyCutPaste);
      document.removeEventListener('paste', this._onCopyCutPaste);
      document.removeEventListener('keydown', this._onKeyDown, true);
      window.removeEventListener('beforeunload', this._onBeforeUnload);

      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (_) {}
    }

    requestFullscreenSafe() {
      try {
        const el = document.documentElement;
        if (!document.fullscreenElement && el.requestFullscreen) {
          el.requestFullscreen().catch(() => {});
        }
      } catch (_) {}
    }

    _beginAway(reason) {
      if (!this.active || this.invalidated) return;
      if (Date.now() < this.graceUntil) return;
      if (this.awayStartedAt !== null) return;

      this.awayStartedAt = Date.now();
      this.awayReason = reason;
      this.onAwayTick({
        elapsed: 0,
        remaining: this.awayLimitSeconds,
        reason
      });

      this._clearAwayTimer();
      this.tickInterval = setInterval(() => {
        this._checkAwayDuration();
      }, 250);
    }

    _checkAwayDuration() {
      if (!this.active || this.invalidated || this.awayStartedAt === null) return;
      const elapsed = Math.floor((Date.now() - this.awayStartedAt) / 1000);
      const remaining = Math.max(0, this.awayLimitSeconds - elapsed);

      if (elapsed >= this.awayLimitSeconds) {
        this._triggerInvalidation(
          `Superó el límite de ${this.awayLimitSeconds} segundos fuera de la evaluación (${this.awayReason}).`
        );
        return;
      }

      this.onAwayTick({
        elapsed,
        remaining,
        reason: this.awayReason
      });
    }

    _endAway() {
      if (!this.active || this.invalidated || this.awayStartedAt === null) return;
      const now = Date.now();
      const durationSeconds = Math.max(1, Math.round((now - this.awayStartedAt) / 1000));
      const reason = this.awayReason;

      this._clearAwayTimer();
      const startedIso = new Date(this.awayStartedAt).toISOString();
      this.awayStartedAt = null;
      this.awayReason = '';

      if (durationSeconds >= this.awayLimitSeconds) {
        this.awayEvents.push({
          startedAt: startedIso,
          returnedAt: new Date(now).toISOString(),
          durationSeconds,
          reason
        });
        this._triggerInvalidation(
          `Estuvo fuera de la evaluación durante ${durationSeconds} segundos (límite: ${this.awayLimitSeconds}s — ${reason}).`
        );
        return;
      }

      const event = {
        startedAt: startedIso,
        returnedAt: new Date(now).toISOString(),
        durationSeconds,
        reason
      };
      this.awayEvents.push(event);
      this.onReturn(event, this.getSnapshot());
    }

    _triggerInvalidation(reason) {
      if (this.invalidated) return;
      this.invalidated = true;
      this.invalidReason = reason;
      if (this.awayStartedAt !== null) {
        const now = Date.now();
        this.awayEvents.push({
          startedAt: new Date(this.awayStartedAt).toISOString(),
          returnedAt: new Date(now).toISOString(),
          durationSeconds: Math.max(this.awayLimitSeconds, Math.round((now - this.awayStartedAt) / 1000)),
          reason: this.awayReason || 'Salida prolongada'
        });
        this.awayStartedAt = null;
      }
      this._clearAwayTimer();
      this.onInvalidate(reason, this.getSnapshot());
    }

    _clearAwayTimer() {
      if (this.tickInterval) {
        clearInterval(this.tickInterval);
        this.tickInterval = null;
      }
    }

    _handleVisibility() {
      if (!this.active || this.invalidated) return;
      if (document.hidden) {
        this._beginAway('Cambio de pestaña o ventana minimizada');
      } else {
        this._endAway();
      }
    }

    _handleBlur() {
      if (!this.active || this.invalidated) return;
      this._beginAway('Pérdida de foco / cambio de ventana');
    }

    _handleFocus() {
      if (!this.active || this.invalidated) return;
      if (!document.hidden) {
        this._endAway();
      }
    }

    _handleFullscreen() {
      if (!this.active || this.invalidated) return;
      if (Date.now() < this.graceUntil) return;
      if (!document.fullscreenElement) {
        this.onWarning('Saliste de pantalla completa. Vuelve a pantalla completa para evitar infracciones de seguridad.');
      }
    }

    _handleContextMenu(e) {
      if (!this.active) return;
      e.preventDefault();
      this.copyAttempts++;
      this.onWarning('Clic derecho bloqueado por protocolo de ciberseguridad del examen.');
    }

    _handleCopyCutPaste(e) {
      if (!this.active) return;
      e.preventDefault();
      this.copyAttempts++;
      this.onWarning(`Acción '${e.type.toUpperCase()}' bloqueada durante la evaluación (intento #${this.copyAttempts}).`);
    }

    _handleKeyDown(e) {
      if (!this.active) return;
      const key = (e.key || '').toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      const blockedDevTools =
        key === 'f12' ||
        (ctrl && e.shiftKey && ['i', 'j', 'c', 'k'].includes(key)) ||
        (ctrl && ['u', 's', 'p'].includes(key));

      const blockedClipboard = ctrl && ['c', 'v', 'x'].includes(key);

      if (blockedDevTools || blockedClipboard || key === 'printscreen') {
        e.preventDefault();
        e.stopPropagation();
        this.copyAttempts++;
        this.onWarning('Atajo de teclado restringido durante el examen integrador.');
      }
    }

    _handleBeforeUnload(e) {
      if (!this.active || this.invalidated) return;
      e.preventDefault();
      e.returnValue = 'Tienes un examen integrador en curso. Si sales se perderá o invalidará.';
    }

    getSnapshot() {
      return {
        invalidated: this.invalidated,
        invalidReason: this.invalidReason,
        awayEvents: [...this.awayEvents],
        awayCount: this.awayEvents.length,
        maxAwaySeconds: this.awayEvents.reduce((m, ev) => Math.max(m, Number(ev.durationSeconds || 0)), 0),
        copyAttempts: this.copyAttempts
      };
    }
  }

  global.ExamSecurityGuard = ExamSecurityGuard;
})(window);
