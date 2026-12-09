import type { Translation } from './en';

const de: Translation = {
    common: {
        dialogLabel: 'Integration verbinden',
        close: 'Schließen',
        loading: 'Laden',
        back: 'Zurück',
        copy: 'Kopieren',
        copied: 'Kopiert',
        tryAgain: 'Erneut versuchen',
        connecting: 'Verbinde...',
        connect: 'Verbinden',
        viewGuide: 'Dokumentation ansehen',
        needHelp: 'Benötigen Sie Hilfe?'
    },
    status: {
        expiredTitle: 'Dieser Link ist abgelaufen',
        expiredDescription: 'Verbindungslinks sind 30 Minuten gültig. Kehren Sie zur App zurück und starten Sie die Verbindung erneut.',
        openedDirectlyTitle: 'Öffnen Sie dies aus Ihrer App',
        openedDirectlyDescription:
            'Diese Seite funktioniert nur, wenn die von Ihnen verwendete App sie für Sie öffnet. Kehren Sie zu dieser App zurück und wählen Sie erneut „Verbinden“.',
        errorTitle: 'Etwas ist schiefgelaufen',
        errorDescription: 'Laden Sie die Seite neu und versuchen Sie es erneut. Wenn das Problem weiterhin besteht, wenden Sie sich an den Support der App.'
    },
    integrationsList: {
        title: 'App zum Verbinden auswählen',
        description: 'Im nächsten Schritt melden Sie sich dort an.',
        search: 'Apps suchen',
        noResults: 'Keine Apps passen zu „{query}“',
        noResultsDescription: 'Prüfen Sie die Schreibweise oder leeren Sie die Suche, um alle Apps zu sehen.',
        noIntegrations: 'Keine Apps zum Verbinden',
        noIntegrationsDescription:
            'Diese App hat noch keine Integrationen eingerichtet. Wenden Sie sich an ihren Support, wenn Sie hier welche erwartet haben.',
        connectTo: 'Mit {provider} verbinden',
        error: 'Beim Laden der Konfiguration ist ein Fehler aufgetreten',
        authOAuth: 'OAuth',
        authApiKey: 'API-Schlüssel',
        authBasic: 'Benutzername und Passwort',
        authApp: 'App-Installation',
        authCredentials: 'Zugangsdaten'
    },
    go: {
        connectTitle: '{provider} verbinden',
        connectTo: 'Mit {provider} verbinden',
        formDescription: 'Geben Sie die Daten Ihres {provider}-Kontos ein',
        waitingFor: 'Warten auf {provider}…',
        reopenPopup: 'Pop-up erneut öffnen',
        optional: 'Optional',
        prefilled: 'Vorausgefüllt',
        showValue: 'Wert anzeigen',
        hideValue: 'Wert verbergen',
        externalIdLabel: 'Externe ID',
        externalIdDescription: 'Verwenden Sie diese externe ID beim Einrichten Ihrer IAM-Vertrauensrichtlinie.',
        connect: 'Verbinden',
        successTitle: '{provider} verbunden',
        successDescription: 'Sie können zur App zurückkehren.',
        successDescriptionTab: 'Sie können diesen Tab schließen und zur App zurückkehren.',
        failedTitle: '{provider} konnte nicht verbunden werden',
        failedDescription: 'Beim Verbinden mit {provider} ist ein Fehler aufgetreten. Versuchen Sie es erneut oder prüfen Sie die Fehlerdetails.',
        failedCredentialsDescription: '{provider} hat diese Zugangsdaten nicht akzeptiert. Prüfen Sie sie und versuchen Sie es erneut.',
        failedLimitDescription: 'Diese App hat ihr Verbindungslimit erreicht. Wenden Sie sich an das Support-Team der App.',
        copyErrorDetails: 'Fehlerdetails kopieren',
        showErrorDetails: 'Fehlerdetails anzeigen',
        hideErrorDetails: 'Fehlerdetails ausblenden',
        tryAgain: 'Bitte versuchen Sie es erneut',
        backToList: 'Zurück zur Integrationsliste',
        willConnect: 'Wir werden Sie mit {provider} verbinden',
        popupWarning: 'Ein Popup wird geöffnet, stellen Sie sicher, dass Ihr Browser Popups nicht blockiert',
        popupBlocked: 'Ihr Browser hat das Pop-up blockiert. Erlauben Sie Pop-ups für diese Seite und versuchen Sie es erneut.',
        popupClosed: 'Das Pop-up wurde geschlossen. Die Anmeldung bei {provider} wurde nicht abgeschlossen, daher wurde nichts verbunden.',
        authorizationFailed: 'Autorisierung fehlgeschlagen.',
        invalidCredentials: '{provider} hat Ihre Anmeldedaten nicht validiert. Bitte überprüfen Sie die Werte und versuchen Sie es erneut.',
        resourceCapped: 'Sie haben die maximale Anzahl erlaubter Verbindungen erreicht. Bitte wenden Sie sich an den Administrator.',
        invalidPreconfigured: 'Ein vom Administrator festgelegtes vorkonfiguriertes Feld ist ungültig, bitte wenden Sie sich an den Support'
    }
};

export default de;
