export interface CallAuctionData {
    day: string;
    symbol: string;
    price: string;
    direction: boolean;
    change: string;
}

export interface CallAuctionResponse {
    data: CallAuctionData;
}

export interface ApiResult {
    success: boolean;
    response?: CallAuctionResponse;
    error?: string;
}

export async function getCallAuctionInfo(): Promise<ApiResult> {
    try {
        const requestOptions: RequestInit = {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(15_000),
        };

        const response = await fetch(
            'https://cabinet.uzrvb.uz/api/call_auction',
            requestOptions,
        );

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result: CallAuctionResponse = await response.json();

        return {
            success: true,
            response: result,
            error: undefined,
        };
    } catch (error) {
        return {
            success: false,
            response: undefined,
            error:
                error instanceof Error
                    ? error.message
                    : 'Unknown error occurred',
        };
    }
}
