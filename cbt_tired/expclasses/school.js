import { ROLES } from "./utilities/enums.js" 
import Admin from "./admin.js"
import Teacher from "./teacher.js"
import { getAnAdmin } from "./utilities/helpers.js"

export default class School{

// school
  
  //has admin
  admins = [,]
  
  // get all admins
  getAllAdmins(role){
 

      switch(role){
            case ROLES[0]:
               this.admins.map(admin=>admin)
                    break
            case ROLES[1]:
               this.teachers.map(teacher=>teacher)
                    break
           case ROLES[2]:
                this.students.map(student=>student)
                    break
           case ROLES[3]:
                this.parents.map(parent=>parent)
                    break
        }


  }
  
  
  // get an admin
  getAnAdmin(role){
    getAnAdmin(role)
  }


//   has teachers
  teachers = [,]
  


  // employs teacher
  // admits students
  // has classes
  // has a name
  // has motto
  // has address
  // has classes


    classes = [,]
    subjects = [,]
    students = [,]


    constructor(name,motto){
        this.name = name;
        this.motto = motto;
    }


    schoolCreation(name,role){
        if(!ROLES.includes(role)) throw new Error('please verify the role of this user')

        switch(role){
            case ROLES[0]:
                const a = this.admins.push(new Admin(name))
                console.log('a=>',a)
                    break
            case ROLES[1]:
                this.teachers.push(new Teacher(name))
                    break
           case ROLES[2]:
                this.students.push(new Student(name))
                    break
           case ROLES[3]:
                this.parents.push(new Parent(name))
                    break
        }
    }
}