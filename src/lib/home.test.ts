import { describe, expect, it } from "vitest";
import type { Bye, Division, Entry, Match, Player, SetScore, Tournament } from "@/db/schema";
import { buildClub, type ClubData } from "./club";
import { divisionsNow, ratingRisers } from "./home";
import { nextMatches } from "./next-match";

const player = (id: number): Player => ({
  id,
  firstName: `Игрок${id}`,
  lastName: `Фамилия${id}`,
  gender: "M",
  ntrp: 3.0,
  hand: null,
  backhand: null,
  telegram: null,
  joinedYear: null,
  bio: null,
  photoVersion: 0,
  archived: false,
  createdAt: "",
});

const tournament = (id: number, status: Tournament["status"], date: string): Tournament => ({
  id,
  name: `Турнир ${id}`,
  date,
  startTime: null,
  gatherTime: null,
  location: "",
  description: "",
  format: "americano",
  discipline: "doubles",
  matchFormat: "short4",
  noAd: true,
  awards: "overall",
  thirdPlace: false,
  consolation: false,
  openScoring: true,
  status,
  completedAt: null,
  createdAt: "",
});

const division = (id: number, tournamentId: number): Division => ({
  id,
  tournamentId,
  name: `Категория ${id}`,
  color: "green",
  ntrpMin: null,
  ntrpMax: null,
  courts: ["1", "2", "3"],
  rounds: 3,
  groupCount: null,
  advance: null,
  sortOrder: 0,
});

let nextId = 1;

const entry = (tournamentId: number, divisionId: number, playerId: number): Entry => ({
  id: nextId++,
  tournamentId,
  divisionId,
  player1Id: playerId,
  player2Id: null,
  seed: null,
  groupNo: null,
  withdrawn: false,
  createdAt: "",
});

/** Матч американо: пары, корт, позиция в раунде; со счётом — сыгран. */
function game(
  t: number,
  d: number,
  round: number,
  court: string,
  position: number,
  a: [number, number],
  b: [number, number],
  score?: SetScore,
): Match {
  return {
    id: nextId++,
    tournamentId: t,
    divisionId: d,
    round,
    position,
    court,
    bracket: null,
    groupNo: null,
    a1: a[0],
    a2: a[1],
    b1: b[0],
    b2: b[1],
    entryA: null,
    entryB: null,
    sets: score ? [score] : null,
    gamesA: score ? score[0] : null,
    gamesB: score ? score[1] : null,
    winner: score ? (score[0] > score[1] ? "A" : "B") : null,
    status: score ? "completed" : "scheduled",
    updatedAt: null,
  };
}

const bye = (t: number, d: number, round: number, playerId: number): Bye => ({
  id: nextId++,
  tournamentId: t,
  divisionId: d,
  round,
  playerId,
});

/**
 * Идущий турнир (1): 13 игроков, три раунда. Первый сыгран, во втором сыгран матч на корте 1,
 * на корте 2 идёт матч, а за ним в очереди ещё один. Игрок 13 пропускает второй раунд.
 * Завершённый турнир (2): один матч, пара 1+2 обыграла пару 3+4.
 */
function fixture(liveStatus: Tournament["status"] = "live"): ClubData {
  const ids = Array.from({ length: 13 }, (_, i) => i + 1);
  return {
    players: ids.map(player),
    tournaments: [tournament(1, liveStatus, "2026-12-12"), tournament(2, "completed", "2026-11-28")],
    divisions: [division(10, 1), division(20, 2)],
    entries: [...ids.map((id) => entry(1, 10, id)), ...[1, 2, 3, 4].map((id) => entry(2, 20, id))],
    matches: [
      game(1, 10, 1, "1", 0, [1, 2], [3, 4], [4, 2]),
      game(1, 10, 1, "2", 1, [5, 6], [7, 8], [4, 1]),
      game(1, 10, 1, "3", 2, [9, 10], [11, 12], [3, 4]),
      game(1, 10, 2, "2", 0, [1, 3], [5, 7]),
      game(1, 10, 2, "1", 1, [2, 4], [6, 8], [4, 3]),
      game(1, 10, 2, "2", 2, [9, 11], [10, 12]),
      game(1, 10, 3, "1", 0, [13, 1], [2, 3]),
      game(1, 10, 3, "2", 1, [4, 5], [6, 7]),
      game(1, 10, 3, "3", 2, [8, 9], [10, 11]),
      game(2, 20, 1, "1", 0, [1, 2], [3, 4], [4, 0]),
    ],
    byes: [bye(1, 10, 1, 13), bye(1, 10, 2, 13), bye(1, 10, 3, 12)],
  };
}

describe("главная: сейчас на кортах", () => {
  it("показывает текущий раунд по кортам: сыгранные, идущие и ждущие своей очереди", () => {
    const club = buildClub(fixture());
    const [now] = divisionsNow(club.tournamentsById.get(1)!, club.playersById, true);
    expect(now.state).toBe("playing");
    expect(now.roundTitle).toBe("Раунд 2 из 3");
    expect(now.href).toBe("/tournaments/1?d=10&tab=schedule#round-2");
    expect(now.matches.map((m) => [m.label, m.state])).toEqual([
      ["Корт 1", "done"],
      ["Корт 2", "playing"],
      ["Корт 2", "queued"],
    ]);
    expect(now.matches[0].sets).toEqual([[4, 3]]);
    expect(now.matches[1].a.names).toEqual(["Игрок1 Ф.", "Игрок3 Ф."]);
    expect(now.byes.ids).toEqual([13]);
  });

  it("до старта турнира не пишет «играют»", () => {
    const club = buildClub(fixture("upcoming"));
    const [now] = divisionsNow(club.tournamentsById.get(1)!, club.playersById, false);
    expect(now.matches.map((m) => m.state)).toEqual(["done", "scheduled", "scheduled"]);
  });

  it("отличает доигранную категорию от категории без расписания", () => {
    const club = buildClub(fixture());
    const [finished] = divisionsNow(club.tournamentsById.get(2)!, club.playersById, true);
    expect(finished.state).toBe("finished");
    expect(finished.matches).toEqual([]);

    const empty = buildClub({ ...fixture(), matches: [], byes: [] });
    expect(divisionsNow(empty.tournamentsById.get(1)!, empty.playersById, true)[0].state).toBe("no-schedule");
  });
});

describe("главная: ваш следующий матч", () => {
  const club = buildClub(fixture());
  const { people, next } = nextMatches(club.tournamentsById.get(1)!, club.playersById, true);

  it("перечисляет участников турнира", () => {
    expect(people).toHaveLength(13);
    expect(people.every((p) => p.group === null)).toBe(true);
  });

  it("матч текущего раунда — «Сейчас», с партнёром, соперниками и местом в таблице", () => {
    const mine = next[1];
    expect(mine.match).toMatchObject({
      title: "Раунд 2 · Корт 2",
      when: "Сейчас",
      now: true,
      mine: { ids: [1, 3] },
      rivals: { ids: [5, 7] },
    });
    expect(mine.href).toBe("/tournaments/1?d=10&tab=schedule#round-2");
    expect(mine.standing).toMatch(/^\d+-е место из 13 · \d+ очк(о|а|ов)$/);
    expect(mine.resting).toBeNull();
  });

  it("пропуск раунда отмечается, а следующим показывается матч после него", () => {
    expect(next[13].resting).toBe("Раунд 2");
    expect(next[13].match).toMatchObject({ when: "Следующий раунд", now: false, mine: { ids: [13, 1] } });
  });

  it("до старта турнира показывает первый матч без места в таблице", () => {
    const upcoming = buildClub({ ...fixture("upcoming"), matches: fixture().matches.filter((m) => m.status === "scheduled") });
    const info = nextMatches(upcoming.tournamentsById.get(1)!, upcoming.playersById, false).next[2];
    expect(info.match?.when).toBe("Первый матч");
    expect(info.standing).toBeNull();
  });

  it("когда все матчи сыграны, матча нет, но жеребьёвка отмечена", () => {
    const done = nextMatches(club.tournamentsById.get(2)!, club.playersById, true).next[1];
    expect(done.match).toBeNull();
    expect(done.scheduled).toBe(true);
  });

  it("в турнире постоянных пар матч виден обоим партнёрам, а снявшиеся не в списке", () => {
    const pairs: ClubData = {
      players: [1, 2, 3, 4, 5, 6].map(player),
      tournaments: [{ ...tournament(3, "live", "2026-12-20"), format: "round_robin" }],
      divisions: [division(30, 3)],
      entries: [
        { ...entry(3, 30, 1), id: 301, player2Id: 2 },
        { ...entry(3, 30, 3), id: 302, player2Id: 4 },
        { ...entry(3, 30, 5), id: 303, player2Id: 6, withdrawn: true },
      ],
      matches: [{ ...game(3, 30, 1, "1", 0, [1, 2], [3, 4]), entryA: 301, entryB: 302 }],
      byes: [],
    };
    const club = buildClub(pairs);
    const { people, next } = nextMatches(club.tournamentsById.get(3)!, club.playersById, true);
    expect(people.map((p) => p.id).sort()).toEqual([1, 2, 3, 4]);
    expect(next[2].match).toMatchObject({ title: "Тур 1 · Корт 1", mine: { ids: [1, 2] }, rivals: { ids: [3, 4] } });
    expect(next[5]).toBeUndefined();
  });
});

describe("главная: рост рейтинга", () => {
  it("показывает только тех, кто прибавил, — по убыванию прироста", () => {
    const club = buildClub(fixture());
    const risers = ratingRisers(club, 2);
    expect(risers.map((r) => r.player.id).sort()).toEqual([1, 2]);
    expect(risers.every((r) => r.delta > 0)).toBe(true);
    expect(ratingRisers(club, 1)).toEqual([]);
  });
});
