import { CloudinaryUploadError, uploadBookingDocument } from "@/lib/cloudinary";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";

const allowedTypes=new Map([["application/pdf","pdf"],["image/jpeg","jpg"],["image/png","png"]]);
export async function POST(request:Request){try{await requireApiRole(["tenant_traveler"]);const form=await request.formData();const file=form.get("file");if(!(file instanceof File))return fail("Select a document to upload",400);if(file.size<=0||file.size>5*1024*1024)return fail("Document must be smaller than 5 MB",422);const extension=allowedTypes.get(file.type);if(!extension)return fail("Only PDF, JPG and PNG documents are allowed",422);
// The declared type comes from the browser: check the file really starts like a PDF / JPEG / PNG.
const head=new Uint8Array(await file.slice(0,8).arrayBuffer());const signatures:Record<string,number[]>={pdf:[0x25,0x50,0x44,0x46],jpg:[0xff,0xd8,0xff],png:[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]};if(!signatures[extension].every((byte,index)=>head[index]===byte))return fail("This file is not a valid PDF, JPG or PNG document",422);const fileId=await uploadBookingDocument(file,extension);return ok({fileId,fileName:file.name})}catch(error){if(error instanceof CloudinaryUploadError)return fail(error.message,502);return handleError(error)}}
