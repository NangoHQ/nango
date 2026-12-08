import type { Translation } from './en';

const ja: Translation = {
    common: {
        dialogLabel: 'インテグレーションを接続',
        close: '閉じる',
        loading: '読み込み中',
        back: '戻る',
        copy: 'コピー',
        copied: 'コピーしました',
        tryAgain: '再試行',
        connecting: '接続中...',
        connect: '接続',
        viewGuide: 'ドキュメントを見る',
        needHelp: 'お困りですか？'
    },
    status: {
        expiredTitle: 'このリンクの有効期限が切れています',
        expiredDescription: '接続リンクの有効期間は 30 分です。アプリに戻って、もう一度接続を開始してください。',
        openedDirectlyTitle: 'アプリから開いてください',
        openedDirectlyDescription: 'このページは、お使いのアプリから開いた場合にのみ機能します。そのアプリに戻り、もう一度「接続」を選択してください。',
        errorTitle: '問題が発生しました',
        errorDescription: 'ページを再読み込みして、もう一度お試しください。問題が続く場合は、アプリのサポートにお問い合わせください。'
    },
    integrationsList: {
        title: '接続するアプリを選択',
        description: '次のステップでサインインします。',
        search: 'アプリを検索',
        noResults: '「{query}」に一致するアプリはありません',
        noResultsDescription: 'スペルを確認するか、検索をクリアしてすべてのアプリを表示してください。',
        noIntegrations: '接続できるアプリがありません',
        noIntegrationsDescription: 'このアプリではインテグレーションが設定されていません。表示されるはずだった場合は、アプリのサポートにお問い合わせください。',
        connectTo: '{provider} に接続',
        error: '設定の読み込み中にエラーが発生しました',
        authOAuth: 'OAuth',
        authApiKey: 'APIキー',
        authBasic: 'ユーザー名とパスワード',
        authApp: 'アプリのインストール',
        authCredentials: '認証情報'
    },
    go: {
        connectTitle: '{provider} に接続',
        connectTo: '{provider} に接続する',
        formDescription: '{provider} アカウントの情報を入力してください',
        waitingFor: '{provider} を待っています…',
        reopenPopup: 'ポップアップを再度開く',
        optional: '任意',
        prefilled: '入力済み',
        showValue: '値を表示',
        hideValue: '値を隠す',
        externalIdLabel: '外部 ID',
        externalIdDescription: 'IAM 信頼ポリシーを設定する際は、この外部 ID を使用してください。',
        connect: '接続',
        successTitle: '{provider} に接続しました',
        successDescription: 'アプリに戻ることができます。',
        successDescriptionTab: 'このタブを閉じてアプリに戻ることができます。',
        failedTitle: '{provider} に接続できませんでした',
        failedDescription: '{provider} への接続中に問題が発生しました。もう一度お試しいただくか、エラーの詳細をご確認ください。',
        failedCredentialsDescription: '{provider} はこの認証情報を受け付けませんでした。内容を確認して、もう一度お試しください。',
        failedLimitDescription: 'このアプリは接続数の上限に達しました。アプリのサポートチームにお問い合わせください。',
        copyErrorDetails: 'エラーの詳細をコピー',
        showErrorDetails: 'エラーの詳細を表示',
        hideErrorDetails: 'エラーの詳細を非表示',
        tryAgain: 'もう一度お試しください',
        backToList: 'インテグレーション一覧に戻る',
        willConnect: '{provider} に接続します。',
        popupWarning: 'ポップアップが開きます。ブラウザがポップアップをブロックしないようにしてください。',
        popupBlocked: 'ブラウザがポップアップをブロックしました。このサイトのポップアップを許可してから、もう一度お試しください。',
        popupClosed: 'ポップアップが閉じられました。{provider} へのサインインが完了しなかったため、何も接続されていません。',
        authorizationFailed: '認証に失敗しました。',
        invalidCredentials: '{provider} が認証情報を検証できませんでした。入力内容を確認して、もう一度お試しください。',
        resourceCapped: '許可されている接続数の上限に達しました。管理者にお問い合わせください。',
        invalidPreconfigured: '管理者が事前設定したフィールドが無効です。サポートまでお問い合わせください。'
    }
};

export default ja;
