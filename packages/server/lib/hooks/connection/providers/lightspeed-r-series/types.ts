export interface LightspeedRSeriesAccount {
    accountID: string;
    name?: string;
}

export interface LightspeedRSeriesAccountResponse {
    Account?: LightspeedRSeriesAccount | LightspeedRSeriesAccount[];
}
