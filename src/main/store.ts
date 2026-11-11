import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

interface UserData {
    completedIds: string[];
}

const dataPath = () => path.join(app.getPath('userData'), 'user-data.json');

function load(): UserData {
    try {
        const data = JSON.parse(fs.readFileSync(dataPath(), 'utf8'));
        return { completedIds: Array.isArray(data.completedIds) ? data.completedIds : [] }
    } catch {
        return { completedIds: [] };
    }
}

function save(data: UserData): void {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    const tmp = `${dataPath()}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, dataPath());
}

export function getCompletedIds(): Set<string> {
    return new Set(load().completedIds);
}

export function setDone(id: string, done: boolean): void {
    const completed = getCompletedIds();
    if (done) completed.add(id);
    else completed.delete(id);
    save({ ...load(), completedIds: [...completed] });
}