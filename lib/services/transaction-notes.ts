import {auditText} from './audit-validation';
import {InputError} from './ledger-movements';

export function transactionNote(value:unknown):string|null {
 const note=auditText(value,'transaction note',false,2000);
 return note||null;
}

function hasNoteField(body:unknown):body is {note:unknown} {
 return body!==null&&typeof body==='object'&&!Array.isArray(body)&&Object.hasOwn(body,'note');
}

export function transactionNoteFromBody(body:unknown):string|null {
 if(!hasNoteField(body))throw new InputError('Enter a valid transaction note.');
 return transactionNote(body.note);
}
