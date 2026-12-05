(function (global) {
  'use strict';

  function loadImageAsDataURL(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 256;
          canvas.height = img.naturalHeight || 256;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  function formatDuration(sec) {
    const s = Math.max(0, Number(sec || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins} min ${String(rem).padStart(2, '0')} seg`;
  }

  function formatDateTime(iso) {
    try {
      return new Date(iso).toLocaleString('es-AR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return String(iso || '');
    }
  }

  function safeFilename(str) {
    return String(str || 'examen')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 50);
  }

  async function generateExamPDF(submission, config) {
    const inst = config?.institution || {
      name: 'Centro Educativo Nonogasta "Rosario Ocampo de Iribarren" N° 406',
      orientation: 'Secundario Técnico en Informática Profesional y Personal',
      location: 'Nonogasta, La Rioja, Argentina',
      logoDark: 'assets/logos/LOGO1.png',
      logoLight: 'assets/logos/LOGO2.png'
    };
    const teacher = config?.teacher || {
      name: 'Guardia Sebastián Nicolás',
      title: 'Técnico Superior en Sistemas y Redes Informáticas'
    };

    const jspdfLib = global.jspdf && global.jspdf.jsPDF ? global.jspdf.jsPDF : null;
    if (!jspdfLib) {
      openPrintableCertificate(submission, inst, teacher);
      return;
    }

    const doc = new jspdfLib({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 14;

    const [logo1, logo2] = await Promise.all([
      loadImageAsDataURL(inst.logoDark || 'assets/logos/LOGO1.png'),
      loadImageAsDataURL(inst.logoLight || 'assets/logos/LOGO2.png')
    ]);

    // Institutional Dark Maroon/Espresso Header Banner (#280402) + Gold Border (#FBF69C)
    doc.setFillColor(40, 4, 2);
    doc.rect(0, 0, pageW, 38, 'F');
    doc.setFillColor(251, 246, 156);
    doc.rect(0, 38, pageW, 2.2, 'F');

    if (logo1) doc.addImage(logo1, 'PNG', margin, 4.5, 28, 28);
    if (logo2) doc.addImage(logo2, 'PNG', pageW - margin - 28, 4.5, 28, 28);

    doc.setTextColor(251, 246, 156);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('CENTRO EDUCATIVO NONOGASTA', pageW / 2, 12, { align: 'center' });
    doc.setFontSize(10);
    doc.text('"ROSARIO OCAMPO DE IRIBARREN" N° 406', pageW / 2, 17.5, { align: 'center' });

    doc.setTextColor(255, 253, 240);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(inst.orientation || 'Secundario Técnico en Informática Profesional y Personal', pageW / 2, 23, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(251, 246, 156);
    doc.text('CONSTANCIA OFICIAL DE EXAMEN INTEGRADOR FINAL', pageW / 2, 31.5, { align: 'center' });

    let y = 48;

    // Subject & Verification Bar
    doc.setFillColor(250, 247, 232);
    doc.setDrawColor(120, 40, 25);
    doc.roundedRect(margin, y, pageW - margin * 2, 16, 2, 2, 'FD');

    doc.setTextColor(40, 4, 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`ASIGNATURA: ${submission.subjectName || ''}`, margin + 4, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Docente: Tec. Sup. ${teacher.name} (${teacher.title})`, margin + 4, y + 12.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`Código: ${submission.verificationCode || submission.id}`, pageW - margin - 4, y + 12.5, { align: 'right' });

    y += 22;

    // Student Info Grid
    doc.setDrawColor(210, 195, 160);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, pageW - margin * 2, 26, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(40, 4, 2);
    doc.text('DATOS DEL ESTUDIANTE Y SESIÓN', margin + 4, y + 6);
    doc.setDrawColor(235, 224, 180);
    doc.line(margin + 4, y + 8, pageW - margin - 4, y + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(35, 35, 35);
    doc.text(`Apellido y Nombre: ${submission.student?.fullName || '-'}`, margin + 4, y + 14);
    doc.text(`Año: ${submission.student?.year || '-'}     |     División: ${submission.student?.division || '-'}`, margin + 4, y + 20.5);
    doc.text(`Fecha de entrega: ${formatDateTime(submission.submittedAt)}`, pageW / 2 + 6, y + 14);
    doc.text(`Tiempo empleado: ${formatDuration(submission.elapsedSeconds)}`, pageW / 2 + 6, y + 20.5);

    y += 32;

    // Score Summary Box (50% Theory + 50% Practice = 100% / 10)
    const isInvalid = submission.status === 'INVALIDADO';
    const isApproved = submission.status === 'APROBADO';

    if (isInvalid) {
      doc.setFillColor(165, 20, 20);
    } else if (isApproved) {
      doc.setFillColor(40, 4, 2);
    } else {
      doc.setFillColor(95, 24, 14);
    }
    doc.roundedRect(margin, y, pageW - margin * 2, 30, 3, 3, 'F');

    doc.setTextColor(251, 246, 156);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('RESULTADO FINAL DE LA EVALUACIÓN INTEGRADORA (CRITERIO 50% TEORÍA / 50% PRÁCTICA)', pageW / 2, y + 6.5, { align: 'center' });

    const colW = (pageW - margin * 2) / 4;
    const cols = [
      { label: 'TEORÍA (50%)', value: `${Number(submission.theory?.percentage || 0).toFixed(2)}%` },
      { label: 'PRÁCTICA (50%)', value: `${Number(submission.practice?.percentage || 0).toFixed(2)}%` },
      { label: 'TOTAL (100%)', value: `${Number(submission.totalPercentage || 0).toFixed(2)}%` },
      { label: 'NOTA FINAL (1-10)', value: `${Number(submission.finalGrade || 0).toFixed(2)} / 10` }
    ];

    cols.forEach((c, i) => {
      const cx = margin + colW * i + colW / 2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(245, 238, 190);
      doc.text(c.label, cx, y + 14.5, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(255, 255, 255);
      doc.text(c.value, cx, y + 22, { align: 'center' });
    });

    doc.setFontSize(9);
    doc.setTextColor(251, 246, 156);
    doc.text(`CONDICIÓN: ${submission.gradeLabel || submission.status}`, pageW / 2, y + 28, { align: 'center' });

    y += 37;

    // Security Audit Section
    doc.setFillColor(isInvalid ? 255 : 248, isInvalid ? 236 : 249, isInvalid ? 236 : 250);
    doc.setDrawColor(isInvalid ? 185 : 200, isInvalid ? 30 : 200, isInvalid ? 30 : 200);
    doc.roundedRect(margin, y, pageW - margin * 2, isInvalid ? 20 : 15, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(isInvalid ? 165 : 40, isInvalid ? 15 : 4, isInvalid ? 15 : 2);
    doc.text('AUDITORÍA DE CIBERSEGURIDAD ANTI-COPIA', margin + 4, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(50, 50, 50);
    const sec = submission.security || {};
    doc.text(
      `Salidas de pestaña/ventana: ${sec.awayCount || 0}  |  Máx. tiempo fuera: ${sec.maxAwaySeconds || 0}s (límite 60s)  |  Intentos bloqueados: ${sec.copyAttempts || 0}`,
      margin + 4,
      y + 11
    );
    if (isInvalid && sec.invalidReason) {
      doc.setTextColor(165, 15, 15);
      doc.setFont('helvetica', 'bold');
      doc.text(`Motivo de invalidación: ${sec.invalidReason}`, margin + 4, y + 16.8);
    }

    y += (isInvalid ? 26 : 21);

    // Practice Summary Section
    doc.setTextColor(40, 4, 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('DETALLE DE EVALUACIÓN PRÁCTICA', margin, y);
    y += 5;

    const pDetails = submission.practice?.details || [];
    if (pDetails.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 80);
      doc.text('Sin detalle práctico registrado (o calificación manual del docente).', margin, y + 2);
      y += 8;
    } else {
      for (const pd of pDetails) {
        if (y > pageH - 45) {
          doc.addPage();
          y = 18;
        }
        doc.setFillColor(252, 250, 242);
        doc.setDrawColor(215, 200, 165);
        doc.roundedRect(margin, y, pageW - margin * 2, 16, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(40, 4, 2);
        doc.text(`${pd.title || pd.exerciseId}`, margin + 3, y + 5.5);
        doc.text(`${Number(pd.score || 0).toFixed(2)} / ${Number(pd.weight || 50)}%`, pageW - margin - 3, y + 5.5, { align: 'right' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(60, 60, 60);
        const fbLines = doc.splitTextToSize(pd.feedback || '', pageW - margin * 2 - 6);
        doc.text(fbLines.slice(0, 2), margin + 3, y + 10.5);
        y += 19;

        if (pd.code && pd.code.trim()) {
          const codeLines = doc.splitTextToSize(pd.code.trim(), pageW - margin * 2 - 8).slice(0, 14);
          const boxH = Math.max(10, codeLines.length * 3.6 + 4);
          if (y + boxH > pageH - 28) {
            doc.addPage();
            y = 18;
          }
          doc.setFillColor(30, 18, 16);
          doc.roundedRect(margin, y, pageW - margin * 2, boxH, 1.5, 1.5, 'F');
          doc.setFont('courier', 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(251, 246, 156);
          doc.text(codeLines, margin + 3, y + 4.5);
          y += boxH + 4;
        }
      }
    }

    // Theory Summary
    if (y > pageH - 55) {
      doc.addPage();
      y = 18;
    }
    doc.setTextColor(40, 4, 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('RESUMEN DE EVALUACIÓN TEÓRICA', margin, y);
    y += 5;

    const breakdown = submission.theory?.breakdown || [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(50, 50, 50);
    doc.text(
      `Preguntas evaluadas: ${breakdown.length}  |  Puntaje obtenido: ${Number(submission.theory?.percentage || 0).toFixed(2)}% / ${Number(submission.theory?.maxPercentage || 50)}%`,
      margin,
      y + 1
    );
    y += 6;

    // Compact table of theory items
    const colWidths = [12, 118, 22, 30];
    doc.setFillColor(40, 4, 2);
    doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
    doc.setTextColor(251, 246, 156);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text('#', margin + 2, y + 4.5);
    doc.text('Consigna / Tema', margin + colWidths[0] + 2, y + 4.5);
    doc.text('Tipo', margin + colWidths[0] + colWidths[1] + 2, y + 4.5);
    doc.text('Puntaje', pageW - margin - 2, y + 4.5, { align: 'right' });
    y += 6.5;

    breakdown.forEach((b, index) => {
      if (y > pageH - 26) {
        doc.addPage();
        y = 18;
      }
      doc.setFillColor(index % 2 === 0 ? 255 : 250, index % 2 === 0 ? 255 : 247, index % 2 === 0 ? 255 : 238);
      doc.rect(margin, y, pageW - margin * 2, 6.2, 'F');
      doc.setDrawColor(232, 224, 200);
      doc.line(margin, y + 6.2, pageW - margin, y + 6.2);

      doc.setTextColor(40, 40, 40);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.text(String(index + 1), margin + 2, y + 4.2);
      const shortQ = String(b.text || '').slice(0, 74) + (String(b.text || '').length > 74 ? '...' : '');
      doc.text(shortQ, margin + colWidths[0] + 2, y + 4.2);
      const tipoLabel = b.type === 'single' ? 'Única' : b.type === 'multiple' ? 'Múltiple' : 'Desarrollo';
      doc.text(tipoLabel, margin + colWidths[0] + colWidths[1] + 2, y + 4.2);
      doc.text(`${Number(b.earned || 0).toFixed(2)}/${Number(b.maxPts || 2.5)}`, pageW - margin - 2, y + 4.2, { align: 'right' });
      y += 6.2;
    });

    if (submission.teacherNotes) {
      y += 6;
      if (y > pageH - 35) {
        doc.addPage();
        y = 18;
      }
      doc.setFillColor(252, 248, 228);
      doc.setDrawColor(160, 120, 40);
      doc.roundedRect(margin, y, pageW - margin * 2, 16, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(40, 4, 2);
      doc.text('OBSERVACIONES DEL DOCENTE:', margin + 3, y + 5.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.text(doc.splitTextToSize(submission.teacherNotes, pageW - margin * 2 - 6).slice(0, 2), margin + 3, y + 10.5);
      y += 20;
    }

    // Signatures Footer
    const footerY = Math.max(y + 12, pageH - 28);
    if (footerY > pageH - 20) {
      doc.addPage();
    }
    const sigY = pageH - 22;
    doc.setDrawColor(40, 4, 2);
    doc.line(margin + 8, sigY, margin + 74, sigY);
    doc.line(pageW - margin - 74, sigY, pageW - margin - 8, sigY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(60, 60, 60);
    doc.text('Firma del Estudiante', margin + 41, sigY + 4.5, { align: 'center' });
    doc.text(submission.student?.fullName || '', margin + 41, sigY + 8.5, { align: 'center' });

    doc.text(`Docente: Tec. Sup. ${teacher.name}`, pageW - margin - 41, sigY + 4.5, { align: 'center' });
    doc.text('C.E.N. N° 406 — Nonogasta, La Rioja', pageW - margin - 41, sigY + 8.5, { align: 'center' });

    const filename = `Constancia_${safeFilename(submission.subjectCode)}_${safeFilename(submission.student?.fullName)}.pdf`;
    doc.save(filename);
  }

  function openPrintableCertificate(submission, inst, teacher) {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!DOCTYPE html>
      <html lang="es"><head><meta charset="utf-8">
      <title>Constancia Examen Integrador - ${submission.student?.fullName || ''}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #280402; padding: 24px; }
        .hdr { background: #280402; color: #FBF69C; padding: 18px; border-radius: 8px; display:flex; align-items:center; justify-content:space-between; }
        .hdr img { width: 68px; height: 68px; object-fit: contain; }
        .grid { display:grid; grid-template-columns: repeat(4,1fr); gap:10px; margin:18px 0; }
        .box { border:1px solid #280402; border-radius:8px; padding:12px; text-align:center; background:#FFFDF2; }
        .box strong { display:block; font-size:20px; margin-top:4px; }
      </style></head><body>
      <div class="hdr">
        <img src="${inst.logoDark || 'assets/logos/LOGO1.png'}" alt="Logo CEN" />
        <div style="text-align:center">
          <h2 style="margin:0">${inst.name}</h2>
          <p style="margin:4px 0 0">${inst.orientation}</p>
          <strong>CONSTANCIA DE EXAMEN INTEGRADOR</strong>
        </div>
        <img src="${inst.logoLight || 'assets/logos/LOGO2.png'}" alt="Logo CEN" />
      </div>
      <h3>Asignatura: ${submission.subjectName}</h3>
      <p><strong>Estudiante:</strong> ${submission.student?.fullName} | <strong>Año:</strong> ${submission.student?.year} | <strong>División:</strong> ${submission.student?.division}</p>
      <p><strong>Docente:</strong> Tec. Sup. ${teacher.name} | <strong>Código:</strong> ${submission.verificationCode}</p>
      <div class="grid">
        <div class="box">Teoría (50%)<strong>${Number(submission.theory?.percentage || 0).toFixed(2)}%</strong></div>
        <div class="box">Práctica (50%)<strong>${Number(submission.practice?.percentage || 0).toFixed(2)}%</strong></div>
        <div class="box">Total (100%)<strong>${Number(submission.totalPercentage || 0).toFixed(2)}%</strong></div>
        <div class="box">Nota Final<strong>${Number(submission.finalGrade || 0).toFixed(2)} / 10</strong></div>
      </div>
      <p><strong>Estado:</strong> ${submission.gradeLabel || submission.status}</p>
      <script>window.onload = function(){ window.print(); };</script>
      </body></html>`);
    win.document.close();
  }

  global.PdfGenerator = {
    generateExamPDF,
    formatDuration,
    formatDateTime
  };
})(window);
