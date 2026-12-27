// ============================================================
// Conversores fila ⇄ aplicación
//
// Vivían en lib/supabase.js, pero nunca tuvieron nada de Supabase: son
// el mapeo entre los nombres de columna (inglés, snake_case) y los de la
// aplicación (camelCase). Al migrar a Cloudflare se quedan intactos, y
// por eso la API del Worker devuelve FILAS y no objetos ya convertidos:
// así CalendarView, ClientModal y Workspace no se enteran del cambio.
//
// `owner_id` ya no viaja desde aquí. Lo impone la capa de acceso del
// Worker a partir de la sesión: si el navegador pudiera fijarlo,
// cualquiera escribiría en nombre de otro.
// ============================================================

/**
 * Convierte un cliente del formato de la aplicación al de la base de datos.
 *
 * Ya no hay token de GitHub por cliente: lo lleva la función `github-adn`
 * con un único token del servidor.
 */
export function clientToRow(client) {
  return {
    id: client.dbId || undefined,
    name: client.name,
    industry: client.industry || "",
    instagram: client.instagram || "",
    phone: client.phone || "",
    whatsapp: client.whatsapp || "",
    sucursales: client.sucursales || "",
    direcciones: client.direcciones || "",
    primary_color: client.primaryColor || "#1E90FF",
    secondary_color: client.secondaryColor || "#FFFFFF",
    accent_color: client.accentColor || "#F5A623",
    logo: client.logo || null,
    descripcion: client.descripcion || "",
    valores: client.valores || "",
    audiencia: client.audiencia || "",
    competencia: client.competencia || "",
    estilo_guion: client.estiloGuion || "",
    estilo_locucion: client.estiloLocucion || "",
    ai_instructions: client.aiInstructions || "",
    hashtags: client.hashtags || "",
    notas_inspeccion: client.notasInspeccion || "",
    github_repo: client.githubRepo || "",
    revision_interna: client.revisionInterna ? 1 : 0,
    programar_al_aprobar: client.programarAlAprobar ? 1 : 0,
    // ¿Aprueba antes de publicar? Sí por defecto (0081): sólo un «no» explícito lo apaga.
    aprueba_antes: client.apruebaAntes === false ? 0 : 1,
    github_folder: client.githubFolder || "",
    github_context: client.githubContext || "",
    drive_folder: client.driveFolder || "",
    competidores: client.competidores || [],
    meta_recipe: client.metaRecipe || null,
    meta_recipe_sha: client.metaRecipeSha || "",
    meta_recipe_at: client.metaRecipeAt || null,
    visual_style: client.visualStyle || "",
    saved_categories: client.savedCategories || [],
    weekly_structure: client.weeklyStructure || [],
    fechas_especiales: client.fechasEspeciales || null,
    ritmo_contenido: client.ritmoContenido || null,
    plan_contenido: client.planContenido || null,
    notas_semana: client.notasSemana || null,
  };
}

/** Inverso de clientToRow. */
export function rowToClient(row) {
  return {
    id: row.id,
    dbId: row.id,
    name: row.name,
    industry: row.industry,
    instagram: row.instagram,
    phone: row.phone,
    whatsapp: row.whatsapp,
    sucursales: row.sucursales,
    direcciones: row.direcciones,
    primaryColor: row.primary_color,
    secondaryColor: row.secondary_color,
    accentColor: row.accent_color,
    logo: row.logo,
    descripcion: row.descripcion,
    valores: row.valores,
    audiencia: row.audiencia,
    competencia: row.competencia,
    estiloGuion: row.estilo_guion,
    estiloLocucion: row.estilo_locucion,
    aiInstructions: row.ai_instructions || "",
    hashtags: row.hashtags,
    notasInspeccion: row.notas_inspeccion,
    visualStyle: row.visual_style || "",
    githubRepo: row.github_repo,
    revisionInterna: row.revision_interna === 1 || row.revision_interna === true,
    programarAlAprobar: row.programar_al_aprobar === 1 || row.programar_al_aprobar === true,
    apruebaAntes: row.aprueba_antes !== 0 && row.aprueba_antes !== false,
    githubFolder: row.github_folder,
    githubContext: row.github_context,
    driveFolder: row.drive_folder || "",
    competidores: Array.isArray(row.competidores) ? row.competidores : [],
    metaRecipe: row.meta_recipe || null,
    metaRecipeSha: row.meta_recipe_sha || "",
    metaRecipeAt: row.meta_recipe_at || null,
    savedCategories: row.saved_categories || [],
    weeklyStructure: row.weekly_structure || [],
    fechasEspeciales: row.fechas_especiales || null,
    ritmoContenido: row.ritmo_contenido || null,
    planContenido: row.plan_contenido || null,
    notasSemana: row.notas_semana || null,
    // El plan semanal ÚNICO (0066, lib/planSemanal.js). Sólo de lectura aquí: lo escribe PUT /api/clientes/<id>/plan-semanal.
    planSemanal: row.plan_semanal || null,
    // Lo esencial de la marca (0102): sólo se lee aquí; se guarda por su propia ruta.
    esencial: row.esencial && typeof row.esencial === "object" ? row.esencial : null,
    // Los días fijos de Mi día por semanas (1 lunes … 6 sábado). Sólo de lectura aquí: `clientToRow` no lo lleva.
    diasTrabajo: Array.isArray(row.dias_trabajo) ? row.dias_trabajo : [],
    // Sólo de lectura aquí: lo escribe el Estudio (/api/estudio/<cliente>/kit), no la ficha.
    kitMarca: row.kit_marca || null,
    savedPlans: [],
    calendars: [],
  };
}

/**
 * `share_token`, `share_enabled` y `share_expires_at` no se escriben desde
 * aquí: los gobiernan las funciones share_calendar y set_share_enabled,
 * que generan el token dentro de la base de datos. Mandarlos en un UPDATE
 * dejaría que el navegador eligiera su propio token.
 */
export function calendarToRow(cal, clientDbId) {
  return {
    id: cal.dbId || undefined,
    client_id: clientDbId,
    name: cal.name || "",
    month: cal.month,
    year: cal.year,
    campaign: cal.campaign || "",
    week_concepts: cal.weekConcepts || [],
    days: cal.days || [],
    generated_at: cal.generatedAt || null,
    allow_editing: cal.allowEditing || false,
    visual_references: cal.visualReferences || [],
    day_labels: cal.dayLabels || {},
    offers: cal.offers || "",
    promo_code: cal.promoCode || "",
    opciones: cal.opciones || {},
  };
}

export function rowToCalendar(row) {
  return {
    id: row.id,
    dbId: row.id,
    name: row.name,
    month: row.month,
    year: row.year,
    campaign: row.campaign,
    weekConcepts: row.week_concepts || [],
    days: row.days || [],
    shareToken: row.share_token || null,
    shareEnabled: row.share_enabled !== false,
    allowEditing: row.allow_editing || false,
    generatedAt: row.generated_at,
    visualReferences: row.visual_references || [],
    dayLabels: row.day_labels || {},
    offers: row.offers || "",
    promoCode: row.promo_code || "",
    // Lo que la agencia decide al enviar el enlace: fecha límite, mensaje
    // para el cliente, programar al aprobar.
    opciones: row.opciones || {},
    revisionEnviada: row.revision_enviada || null,
    revisionRevisor: row.revision_revisor || "",
    // Cuándo abrió el cliente su enlace (lo apunta el enlace público; «Enviar a cliente» lo enseña).
    clienteAbrioAt: row.cliente_abrio_at || null,
  };
}
