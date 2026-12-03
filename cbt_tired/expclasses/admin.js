import User from "./user.js";
import { ROLES } from "./utilities/enums.js";



export default class Admin extends 
User{
    constructor(name){
        const[role] = ROLES;
        super(name,role);
        // this.name = name;
        // this.role = this.role;
    }
}



// admin
    // assigns students to class
    // assigns teachers to subjects
    // manages teachers
    // admin publishes termly reports
    // communicates school status and activities to parents