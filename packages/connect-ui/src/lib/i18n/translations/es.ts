import type { Translation } from './en';

const es: Translation = {
    common: {
        dialogLabel: 'Conectar una integración',
        close: 'Cerrar',
        loading: 'Cargando',
        back: 'Atrás',
        copy: 'Copiar',
        copied: 'Copiado',
        tryAgain: 'Intentar de nuevo',
        connecting: 'Conectando...',
        connect: 'Conectar',
        viewGuide: 'Ver documentación',
        needHelp: '¿Necesitas ayuda?'
    },
    status: {
        expiredTitle: 'Este enlace ha caducado',
        expiredDescription: 'Los enlaces de conexión son válidos durante 30 minutos. Vuelve a la aplicación e inicia la conexión de nuevo.',
        openedDirectlyTitle: 'Ábrelo desde tu aplicación',
        openedDirectlyDescription: 'Esta página solo funciona cuando la aplicación que usas la abre por ti. Vuelve a esa aplicación y elige Conectar de nuevo.',
        errorTitle: 'Algo salió mal',
        errorDescription: 'Recarga la página e inténtalo de nuevo. Si sigue ocurriendo, contacta con el soporte de la aplicación.'
    },
    integrationsList: {
        title: 'Elige una aplicación para conectar',
        description: 'Iniciarás sesión en ella en el siguiente paso.',
        search: 'Buscar aplicaciones',
        noResults: 'Ninguna aplicación coincide con "{query}"',
        noResultsDescription: 'Revisa la ortografía o borra la búsqueda para ver todas las aplicaciones.',
        noIntegrations: 'No hay aplicaciones para conectar',
        noIntegrationsDescription: 'Esta aplicación no ha configurado ninguna integración. Contacta con su soporte si esperabas ver alguna aquí.',
        connectTo: 'Conectar a {provider}',
        error: 'Ocurrió un error al cargar la configuración',
        authOAuth: 'OAuth',
        authApiKey: 'Clave de API',
        authBasic: 'Usuario y contraseña',
        authApp: 'Instalación de la app',
        authCredentials: 'Credenciales'
    },
    go: {
        connectTitle: 'Conectar {provider}',
        connectTo: 'Conectar con {provider}',
        formDescription: 'Introduce los datos de tu cuenta de {provider}',
        waitingFor: 'Esperando a {provider}…',
        reopenPopup: 'Volver a abrir la ventana emergente',
        optional: 'Opcional',
        prefilled: 'Rellenado previamente',
        showValue: 'Mostrar valor',
        hideValue: 'Ocultar valor',
        externalIdLabel: 'ID externo',
        externalIdDescription: 'Usa este ID externo al configurar tu política de confianza de IAM.',
        connect: 'Conectar',
        successTitle: '{provider} conectado',
        successDescription: 'Puedes volver a la aplicación.',
        successDescriptionTab: 'Puedes cerrar esta pestaña y volver a la aplicación.',
        failedTitle: 'No se pudo conectar {provider}',
        failedDescription: 'Algo salió mal al conectar con {provider}. Inténtalo de nuevo o revisa los detalles del error.',
        failedCredentialsDescription: '{provider} no aceptó estas credenciales. Revísalas e inténtalo de nuevo.',
        failedLimitDescription: 'Esta aplicación ha alcanzado su límite de conexiones. Contacta con el equipo de soporte de la aplicación.',
        copyErrorDetails: 'Copiar detalles del error',
        showErrorDetails: 'Mostrar detalles del error',
        hideErrorDetails: 'Ocultar detalles del error',
        tryAgain: 'Por favor, inténtalo de nuevo',
        backToList: 'Volver a la lista de integraciones',
        willConnect: 'Te conectaremos a {provider}',
        popupWarning: 'Se abrirá una ventana emergente, asegúrate de que tu navegador no bloquee las ventanas emergentes',
        popupBlocked: 'Tu navegador bloqueó la ventana emergente. Permite las ventanas emergentes para este sitio y vuelve a intentarlo.',
        popupClosed: 'Se cerró la ventana emergente. No se completó el inicio de sesión en {provider}, así que no se conectó nada.',
        authorizationFailed: 'Error de autorización.',
        invalidCredentials: '{provider} no validó tus credenciales. Por favor verifica los valores e inténtalo de nuevo.',
        resourceCapped: 'Has alcanzado el número máximo de conexiones permitidas. Por favor contacta al administrador.',
        invalidPreconfigured: 'Un campo preconfigurado establecido por el administrador es inválido, por favor contacta al soporte'
    }
};

export default es;
