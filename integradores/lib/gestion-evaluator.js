(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GestionLabEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function countConceptMatches(itemsTextArray, conceptGroups) {
    if (!Array.isArray(conceptGroups) || conceptGroups.length === 0) return { matched: 0, total: 0 };
    const joinedList = itemsTextArray.map(normalizeText).filter(Boolean);
    let matched = 0;
    for (const group of conceptGroups) {
      const hit = group.some((kw) => {
        const nkw = normalizeText(kw);
        return joinedList.some((txt) => txt.includes(nkw));
      });
      if (hit) matched++;
    }
    return { matched, total: conceptGroups.length };
  }

  function gradeDiagramExercise(answerObj, exercise) {
    const weight = Number(exercise.weight || 50);
    const halfWeight = weight / 2; // 25% Use Case Diagram + 25% DER
    const ans = answerObj && typeof answerObj === 'object' ? answerObj : {};
    const exp = exercise.expected || {};

    // ==================== 1. DIAGRAMA DE CASOS DE USO (25%) ====================
    const uc = ans.useCaseDiagram && typeof ans.useCaseDiagram === 'object' ? ans.useCaseDiagram : {};
    const actors = Array.isArray(uc.actors) ? uc.actors.filter((a) => String(a.name || a).trim()) : [];
    const useCases = Array.isArray(uc.useCases) ? uc.useCases.filter((u) => String(u.name || u).trim()) : [];
    const ucLinks = Array.isArray(uc.links) ? uc.links.filter((l) => l && l.from && l.to) : [];

    const actorNames = actors.map((a) => (typeof a === 'string' ? a : a.name));
    const useCaseNames = useCases.map((u) => (typeof u === 'string' ? u : u.name));

    const actorSem = countConceptMatches(actorNames, exp.actorGroups || []);
    const ucSem = countConceptMatches(useCaseNames, exp.useCaseGroups || []);

    const minActors = exp.minActors || 2;
    const minUseCases = exp.minUseCases || 4;

    // Actors (7 pts of 25): rewards both semantic match and valid custom actors
    const actorCountRatio = Math.min(1, actorNames.length / minActors);
    const actorSemRatio = actorSem.total > 0 ? Math.min(1, actorSem.matched / Math.min(minActors, actorSem.total)) : actorCountRatio;
    const actorPts = 7 * (0.45 * actorCountRatio + 0.55 * actorSemRatio);

    // Use Cases (10 pts of 25): rewards clear domain functionalities
    const ucCountRatio = Math.min(1, useCaseNames.length / minUseCases);
    const ucSemRatio = ucSem.total > 0 ? Math.min(1, ucSem.matched / Math.min(3, ucSem.total)) : ucCountRatio;
    const ucPts = 10 * (0.45 * ucCountRatio + 0.55 * ucSemRatio);

    // Links between actors & use cases (8 pts of 25)
    const validLinks = ucLinks.filter((l) => String(l.from).trim() && String(l.to).trim());
    const targetLinks = Math.max(3, minUseCases);
    const linkRatio = Math.min(1, validLinks.length / targetLinks);
    const linkPts = 8 * linkRatio;

    const useCaseScore = Math.min(halfWeight, Math.round(((actorPts + ucPts + linkPts) / 25) * halfWeight * 100) / 100);

    // ==================== 2. DIAGRAMA ENTIDAD - RELACIÓN DER (25%) ====================
    const der = ans.derDiagram && typeof ans.derDiagram === 'object' ? ans.derDiagram : {};
    const entities = Array.isArray(der.entities) ? der.entities.filter((e) => e && String(e.name || '').trim()) : [];
    const relations = Array.isArray(der.relations) ? der.relations.filter((r) => r && r.from && r.to) : [];

    const entityNames = entities.map((e) => e.name);
    const entitySem = countConceptMatches(entityNames, exp.entityGroups || []);

    const minEntities = exp.minEntities || 3;
    const minRelations = exp.minRelations || 2;

    // Entities (8 pts of 25)
    const entCountRatio = Math.min(1, entities.length / minEntities);
    const entSemRatio = entitySem.total > 0 ? Math.min(1, entitySem.matched / Math.min(minEntities, entitySem.total)) : entCountRatio;
    const entPts = 8 * (0.45 * entCountRatio + 0.55 * entSemRatio);

    // Attributes + PK + FK (9 pts of 25)
    let entitiesWithAttrs = 0;
    let entitiesWithPk = 0;
    let fkCount = 0;
    for (const ent of entities) {
      const attrs = Array.isArray(ent.attributes) ? ent.attributes.filter((a) => a && String(a.name || '').trim()) : [];
      if (attrs.length >= 2) entitiesWithAttrs++;
      if (attrs.some((a) => a.isPk)) entitiesWithPk++;
      fkCount += attrs.filter((a) => a.isFk).length;
    }
    const attrRatio = entities.length > 0 ? Math.min(1, entitiesWithAttrs / minEntities) : 0;
    const pkRatio = entities.length > 0 ? Math.min(1, entitiesWithPk / minEntities) : 0;
    const fkRatio = fkCount >= 1 ? 1 : 0.4; // Partial credit even if modeled via N:M relation without explicit FK yet
    const attrPts = 9 * (0.40 * attrRatio + 0.40 * pkRatio + 0.20 * fkRatio);

    // Relations & Cardinalities (8 pts of 25)
    const validRels = relations.filter((r) => ['1:1', '1:N', 'N:1', 'N:M'].includes(r.cardinality || '1:N'));
    const relRatio = Math.min(1, validRels.length / minRelations);
    const relPts = 8 * relRatio;

    const derScore = Math.min(halfWeight, Math.round(((entPts + attrPts + relPts) / 25) * halfWeight * 100) / 100);
    const totalScore = Math.min(weight, Math.round((useCaseScore + derScore) * 100) / 100);

    const feedbackParts = [
      `Casos de Uso (${useCaseScore.toFixed(2)}/${halfWeight}%): ${actorNames.length} actor(es), ${useCaseNames.length} caso(s) de uso, ${validLinks.length} relación(es).`,
      `DER Base de Datos (${derScore.toFixed(2)}/${halfWeight}%): ${entities.length} entidad(es), ${entitiesWithPk} con PK, ${fkCount} FK, ${validRels.length} relación(es) con cardinalidad.`
    ];

    return {
      exerciseId: exercise.id,
      title: exercise.title,
      weight,
      score: totalScore,
      useCaseScore,
      derScore,
      summary: {
        actorsCount: actorNames.length,
        useCasesCount: useCaseNames.length,
        ucLinksCount: validLinks.length,
        entitiesCount: entities.length,
        entitiesWithPk,
        fkCount,
        relationsCount: validRels.length
      },
      feedback: feedbackParts.join(' ')
    };
  }

  function gradeGestionPractice(practiceAnswers, exercises) {
    const details = [];
    let totalScore = 0;

    for (const ex of exercises || []) {
      const res = gradeDiagramExercise(practiceAnswers ? practiceAnswers[ex.id] : null, ex);
      totalScore += res.score;
      details.push(res);
    }

    return {
      totalScore: Math.round(totalScore * 100) / 100,
      details
    };
  }

  return {
    gradeDiagramExercise,
    gradeGestionPractice
  };
});
