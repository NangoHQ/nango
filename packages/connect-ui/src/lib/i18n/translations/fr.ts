import type { Translation } from './en';

const fr: Translation = {
    common: {
        dialogLabel: 'Connecter une intégration',
        close: 'Fermer',
        loading: 'Chargement',
        back: 'Retour',
        copy: 'Copier',
        copied: 'Copié',
        tryAgain: 'Réessayer',
        connecting: 'Connexion en cours...',
        connect: 'Connecter',
        viewGuide: 'Voir la documentation',
        needHelp: "Besoin d'aide ?"
    },
    status: {
        expiredTitle: 'Ce lien a expiré',
        expiredDescription: "Les liens de connexion sont valables 30 minutes. Retournez dans l'application et relancez la connexion.",
        openedDirectlyTitle: 'Ouvrez cette page depuis votre application',
        openedDirectlyDescription:
            "Cette page ne fonctionne que lorsque l'application que vous utilisez l'ouvre pour vous. Retournez dans cette application et choisissez à nouveau Se connecter.",
        errorTitle: "Une erreur s'est produite",
        errorDescription: "Actualisez la page et réessayez. Si le problème persiste, contactez le support de l'application."
    },
    integrationsList: {
        title: 'Choisissez une application à connecter',
        description: "Vous vous y connecterez à l'étape suivante.",
        search: 'Rechercher des applications',
        noResults: 'Aucune application ne correspond à « {query} »',
        noResultsDescription: "Vérifiez l'orthographe ou effacez la recherche pour voir toutes les applications.",
        noIntegrations: 'Aucune application à connecter',
        noIntegrationsDescription: "Cette application n'a configuré aucune intégration. Contactez son support si vous pensiez en voir ici.",
        connectTo: 'Se connecter à {provider}',
        error: 'Une erreur est survenue lors du chargement de la configuration',
        authOAuth: 'OAuth',
        authApiKey: 'Clé API',
        authBasic: "Nom d'utilisateur et mot de passe",
        authApp: "Installation de l'application",
        authCredentials: 'Identifiants'
    },
    go: {
        connectTitle: 'Connecter {provider}',
        connectTo: 'Se connecter à {provider}',
        formDescription: 'Saisissez les informations de votre compte {provider}',
        waitingFor: 'En attente de {provider}…',
        reopenPopup: 'Rouvrir la fenêtre',
        optional: 'Facultatif',
        prefilled: 'Prérempli',
        showValue: 'Afficher la valeur',
        hideValue: 'Masquer la valeur',
        externalIdLabel: 'ID externe',
        externalIdDescription: 'Utilisez cet ID externe pour configurer votre politique de confiance IAM.',
        connect: 'Connecter',
        successTitle: '{provider} connecté',
        successDescription: "Vous pouvez revenir à l'application.",
        successDescriptionTab: "Vous pouvez fermer cet onglet et revenir à l'application.",
        failedTitle: 'Impossible de connecter {provider}',
        failedDescription: "Une erreur s'est produite lors de la connexion à {provider}. Réessayez ou consultez les détails de l'erreur.",
        failedCredentialsDescription: "{provider} n'a pas accepté ces identifiants. Vérifiez-les et réessayez.",
        failedLimitDescription: "Cette application a atteint sa limite de connexions. Contactez l'équipe d'assistance de l'application.",
        copyErrorDetails: "Copier les détails de l'erreur",
        showErrorDetails: "Afficher les détails de l'erreur",
        hideErrorDetails: "Masquer les détails de l'erreur",
        tryAgain: 'Veuillez réessayer',
        backToList: 'Retour à la liste des intégrations',
        willConnect: 'Nous allons vous connecter à {provider}',
        popupWarning: "Une fenêtre pop-up va s'ouvrir, veuillez vous assurer que votre navigateur ne bloque pas les pop-ups",
        popupBlocked: 'Votre navigateur a bloqué la fenêtre. Autorisez les pop-ups pour ce site, puis réessayez.',
        popupClosed: "La fenêtre a été fermée. La connexion à {provider} n'a pas été terminée, rien n'a donc été connecté.",
        authorizationFailed: "Échec de l'autorisation.",
        invalidCredentials: "{provider} n'a pas validé vos identifiants. Veuillez vérifier les valeurs et réessayer.",
        resourceCapped: "Vous avez atteint le nombre maximum de connexions autorisées. Veuillez contacter l'administrateur.",
        invalidPreconfigured: "Un champ préconfiguré par l'administrateur n'est pas valide, veuillez contacter le support"
    }
};

export default fr;
