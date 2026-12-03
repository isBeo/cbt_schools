import { ROLES } from "./utilities/enums.js"; 

export default class User{
    constructor(name,role){
        if(ROLES.includes(role)){
            this.role = role;
            this.name = name;
        }else{

            if(role===undefined || !role.length>=1){
                console.error('\n\n choose a valid role for this user')
            }
            else{

                console.error(`
    This user has invalid credidentials 
       ---> roles can only be either
        "admin", "teacher", "student" or "parent"
              
        `)
            }

           
        }
    }
}