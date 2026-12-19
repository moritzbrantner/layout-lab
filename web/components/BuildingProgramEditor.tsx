"use client";

import {useRef, useState, type ChangeEvent} from "react";
import {
  buildingProjectLimits as limits,
  parseBuildingProject,
  serializeBuildingProject,
  validateBuildingProject,
  type BuildingProject,
} from "@/lib/building-project";
import styles from "./BuildingProgramEditor.module.css";

type EditorProps = {project: BuildingProject; onApply: (project: BuildingProject) => void};

function NumberField({label, value, min, max, onChange}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return <label>{label}
    <input type="number" step={1} min={min} max={Number.isFinite(max) ? max : undefined} value={Number.isNaN(value) ? "" : value}
      onChange={event => onChange(event.currentTarget.valueAsNumber)}/>
  </label>;
}

export function BuildingProgramEditor(props: EditorProps) {
  return <ProgramDraft key={JSON.stringify(props.project)} {...props}/>;
}

function ProgramDraft({project, onApply}: EditorProps) {
  const [draft, setDraft] = useState(project);
  const [roomKeys, setRoomKeys] = useState(() => project.program.rooms.map((_, index) => index));
  const nextRoomKey = useRef(roomKeys.length);
  const importRequest = useRef(0);
  const [feedback, setFeedback] = useState<{kind: "error" | "status"; text: string} | null>(null);
  const {program, roomNames} = draft;
  const dirty = JSON.stringify(draft) !== JSON.stringify(project);

  function replaceDraft(next: BuildingProject) {
    importRequest.current++;
    setDraft(next);
    setFeedback(null);
  }

  function editProgram(changes: Partial<BuildingProject["program"]>) {
    replaceDraft({...draft, program: {...program, ...changes}});
  }

  function reportError(error: unknown) {
    setFeedback({kind: "error", text: error instanceof Error ? error.message : "The room program could not be opened."});
  }

  async function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }
    const request = ++importRequest.current;
    try {
      if (file.size > limits.fileBytes) {
        throw new Error("Room program files must be at most 32 KB.");
      }
      const imported = parseBuildingProject(await file.text());
      if (request === importRequest.current) {
        setDraft(imported);
        setRoomKeys(imported.program.rooms.map(() => nextRoomKey.current++));
        setFeedback({kind: "status", text: "Room program loaded into the draft."});
      }
    } catch (error) {
      if (request === importRequest.current) {
        reportError(error);
      }
    }
  }

  function addRoom() {
    const roomNumber = program.rooms.length;
    replaceDraft({
      ...draft,
      roomNames: [...roomNames, `Room ${roomNumber + 1}`],
      program: {
        ...program,
        rooms: [...program.rooms, {width: 1, depth: 1, target: {x: 0, y: 0}}],
        passages: [...program.passages, [0, roomNumber]],
      },
    });
    setRoomKeys([...roomKeys, nextRoomKey.current++]);
  }

  function removeRoom(index: number) {
    replaceDraft({
      ...draft,
      roomNames: roomNames.filter((_, room) => room !== index),
      program: {
        ...program,
        rooms: program.rooms.filter((_, room) => room !== index),
        passages: program.passages.filter(pair => !pair.includes(index)).map(([a, b]) =>
          [a > index ? a - 1 : a, b > index ? b - 1 : b]),
      },
    });
    setRoomKeys(roomKeys.filter((_, room) => room !== index));
  }

  function downloadProject() {
    try {
      const json = serializeBuildingProject(draft);
      const link = document.createElement("a");
      const filename = draft.name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "");
      link.download = `${filename || "room-program"}.json`;
      link.href = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
      link.click();
      setFeedback({kind: "status", text: "Room program JSON downloaded."});
    } catch (error) {
      reportError(error);
    }
  }

  return <form className={styles.editor} noValidate onSubmit={event => {
    event.preventDefault();
    try {
      const validated = validateBuildingProject(draft);
      importRequest.current++;
      onApply(validated);
    } catch (error) {
      reportError(error);
    }
  }}>
    <h2>Room program editor</h2>
    <div className={styles.fields}>
      <label>Project name
        <input type="text" maxLength={limits.nameLength} value={draft.name}
          onChange={event => replaceDraft({...draft, name: event.currentTarget.value})}/>
      </label>
      <NumberField label="Envelope width" value={program.width} min={1} max={limits.width}
        onChange={width => editProgram({width})}/>
      <NumberField label="Envelope depth" value={program.depth} min={1} max={limits.depth}
        onChange={depth => editProgram({depth})}/>
      <NumberField label="West entrance row" value={program.entranceY} min={0} max={program.depth - 1}
        onChange={entranceY => editProgram({entranceY})}/>
    </div>
    <p>Room 1 receives the west entrance. Targets are preferred top-left coordinates, starting at (0, 0).</p>
    <div className={styles.rooms}>
      {program.rooms.map((room, index) => {
        function updateRoom(changes: Partial<typeof room>) {
          editProgram({rooms: program.rooms.map((entry, i) => i === index ? {...entry, ...changes} : entry)});
        }

        return <fieldset key={roomKeys[index]}>
          <legend>Room {index + 1}{index === 0 && " · Entrance"}</legend>
          <div className={styles.fields}>
            <label>Name
              <input type="text" maxLength={limits.nameLength} value={roomNames[index]}
                onChange={event => {
                  const value = event.currentTarget.value;
                  replaceDraft({...draft, roomNames: roomNames.map((name, i) => i === index ? value : name)});
                }}/>
            </label>
            <NumberField label="Width" value={room.width} min={1} max={program.width}
              onChange={width => updateRoom({width})}/>
            <NumberField label="Depth" value={room.depth} min={1} max={program.depth}
              onChange={depth => updateRoom({depth})}/>
            <NumberField label="Target X" value={room.target.x} min={0} max={program.width - 1}
              onChange={x => updateRoom({target: {...room.target, x}})}/>
            <NumberField label="Target Y" value={room.target.y} min={0} max={program.depth - 1}
              onChange={y => updateRoom({target: {...room.target, y}})}/>
          </div>
          <button type="button" disabled={program.rooms.length === 1} onClick={() => removeRoom(index)}
            aria-label={`Remove room ${index + 1}`}>Remove room</button>
        </fieldset>;
      })}
    </div>
    <button type="button" disabled={program.rooms.length >= limits.rooms} onClick={addRoom}>Add room</button>
    <fieldset>
      <legend>Required doors</legend>
      {program.rooms.length === 1 ? <p>The west entrance serves the only room.</p> :
        <div className={styles.doors}>{roomNames.flatMap((first, a) => roomNames.slice(a + 1).map((second, offset) => {
          const b = a + offset + 1;
          const matches = ([left, right]: [number, number]) => (left === a && right === b) || (left === b && right === a);
          return <label key={`${roomKeys[a]}-${roomKeys[b]}`}>
            <input type="checkbox" checked={program.passages.some(matches)} onChange={event => {
              const passages: [number, number][] = event.currentTarget.checked
                ? [...program.passages, [a, b]]
                : program.passages.filter(pair => !matches(pair));
              editProgram({passages});
            }}/>
            <span>{a + 1}. {first} ↔ {b + 1}. {second}</span>
          </label>;
        }))}</div>}
    </fieldset>
    <div className={styles.actions}>
      <button type="submit" disabled={!dirty}>Apply room program</button>
      <button type="button" disabled={!dirty} onClick={() => {
        replaceDraft(project);
        setRoomKeys(project.program.rooms.map(() => nextRoomKey.current++));
      }}>Discard changes</button>
      <button type="button" onClick={downloadProject}>Download program JSON</button>
      <label>Import program JSON
        <input type="file" accept=".json,application/json" onChange={importProject}/>
      </label>
    </div>
    {feedback && <p role={feedback.kind === "error" ? "alert" : "status"}>{feedback.text}</p>}
  </form>;
}
