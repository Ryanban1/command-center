export function friendlyError(err: unknown): string {
    return (err as Error).message.split('Error: ').pop() ?? 'Something went wrong.';
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateInput(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toTimeInput(d: Date): string {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}