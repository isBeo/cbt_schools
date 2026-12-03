
export default class Parent extends 
User{

    constructor(name){
        const [,,,role] = ROLES;
        super(name,role);
        // this.name = name;
        // this.role = this.role;
    }
}
