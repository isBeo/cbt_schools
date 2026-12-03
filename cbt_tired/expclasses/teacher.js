import User from "./user.js";
import { ROLES } from "./utilities/enums.js"; 


export default class Teacher extends 
User{
   constructor(name){
        const [,role] = ROLES;
        super(name,role);
        // this.name = name;
        // this.role = this.role;
    }
}



// teacher
    // manages students activities
    // marks attendance
    // sets exams 
    // sets tests
    // set assignments
    // records scores of students on particular subjects
    // compiles results
    // conducts class lessons